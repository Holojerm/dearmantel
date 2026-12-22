// The questions of a book, in the order they will be printed: one in each
// month's gazette. The family changes any that is still to come, or writes its
// own. One that is printed stays as it was. The person asked can say "Not this
// one", which can be undone, and nobody is reminded of anything.

import { and, asc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { roomMembers } from '#layers/room/server/utils/room-families'
import type { ExtensionDb } from '#server/utils/extensions'

import { fillQuestions, libraryQuestion, mayAsk } from '../../shared/utils/questions'
import type { StoryQuestionView } from '../../shared/utils/story-types'
import type { StoryBookRow, StoryQuestionRow } from '../db/schema'

const { storyQuestions } = tables

/** Months ahead that are filled, so that a family sees what is coming. */
export const QUEUE_MONTHS = 12

export const questionsOf = (db: ExtensionDb, bookId: string): Promise<StoryQuestionRow[]> =>
  db
    .select()
    .from(storyQuestions)
    .where(eq(storyQuestions.bookId, bookId))
    .orderBy(asc(storyQuestions.position), asc(storyQuestions.createdAt))

const toCome = (row: StoryQuestionRow) => !row.printedIn && !row.declinedAt

/**
 * Fills the months ahead from the set, and drops any that what the family has
 * since said about the person rules out. Only questions we put there are
 * dropped: one a member chose or wrote is theirs.
 */
export async function fillQueue(db: ExtensionDb, book: StoryBookRow): Promise<void> {
  const rows = await questionsOf(db, book.id)
  const unfit = rows.filter((row) => {
    const question = row.libraryId ? libraryQuestion(row.libraryId) : null
    return toCome(row) && question && !mayAsk(question, book.care)
  })
  for (const row of unfit) {
    await db
      .delete(storyQuestions)
      .where(and(eq(storyQuestions.id, row.id), isNull(storyQuestions.printedIn)))
  }
  const left = rows.filter((row) => !unfit.includes(row))
  const missing = QUEUE_MONTHS - left.filter(toCome).length
  if (missing <= 0) return
  const next = fillQuestions(
    book.care,
    left.flatMap((row) => row.libraryId ?? []),
    missing,
  )
  const last = left.reduce((most, row) => Math.max(most, row.position), 0)
  // Each row binds eight values, and a statement to D1 takes a hundred.
  for (let at = 0; at < next.length; at += 10) {
    await db
      .insert(storyQuestions)
      .values(
        next.slice(at, at + 10).map((question, index) => ({
          bookId: book.id,
          familyId: book.familyId,
          position: last + at + index + 1,
          libraryId: question.id,
          text: question.ask,
          help: question.help ?? null,
        })),
      )
      // Two members opening the page at once: each question is there once.
      .onConflictDoNothing()
  }
}

export async function questionViews(
  db: ExtensionDb,
  book: StoryBookRow,
): Promise<StoryQuestionView[]> {
  const names = new Map(
    (await roomMembers(db, book.familyId)).map((member) => [member.id, member.name]),
  )
  return (await questionsOf(db, book.id)).map((row) => ({
    id: row.id,
    text: row.text,
    help: row.help,
    askedBy: (row.askedBy && names.get(row.askedBy)) || null,
    printedIn: row.printedIn,
    declined: !!row.declinedAt,
    libraryId: row.libraryId,
  }))
}

export type QueueChange = 'done' | 'printed' | 'not-for-them' | 'already'

const chosen = async (
  db: ExtensionDb,
  book: StoryBookRow,
  pick: { libraryId: string } | { text: string },
): Promise<
  { libraryId: string | null; text: string; help: string | null } | 'not-for-them' | 'already'
> => {
  if ('text' in pick) return { libraryId: null, text: pick.text, help: null }
  const question = libraryQuestion(pick.libraryId)
  if (!question || !mayAsk(question, book.care)) return 'not-for-them'
  const rows = await questionsOf(db, book.id)
  if (rows.some((row) => row.libraryId === question.id)) return 'already'
  return { libraryId: question.id, text: question.ask, help: question.help ?? null }
}

/** Puts another question in the place of one that is still to come. */
export async function swapQuestion(
  db: ExtensionDb,
  book: StoryBookRow,
  questionId: string,
  userId: string,
  pick: { libraryId: string } | { text: string },
): Promise<QueueChange> {
  const next = await chosen(db, book, pick)
  if (typeof next === 'string') return next
  const changed = await db
    .update(storyQuestions)
    // Only one they wrote carries a name: "Asked by Leo" is about the asking.
    .set({ ...next, askedBy: next.libraryId ? null : userId })
    .where(
      and(
        eq(storyQuestions.id, questionId),
        eq(storyQuestions.bookId, book.id),
        isNull(storyQuestions.printedIn),
        isNull(storyQuestions.declinedAt),
      ),
    )
    .returning({ id: storyQuestions.id })
  return changed.length ? 'done' : 'printed'
}

/** Moves one that is still to come to the front, to be asked next. */
export async function askNext(
  db: ExtensionDb,
  book: StoryBookRow,
  questionId: string,
): Promise<QueueChange> {
  const rows = (await questionsOf(db, book.id)).filter(toCome)
  if (!rows.some((row) => row.id === questionId)) return 'printed'
  const first = rows[0]!
  if (first.id === questionId) return 'done'
  await db
    .update(storyQuestions)
    .set({ position: first.position - 1 })
    .where(and(eq(storyQuestions.id, questionId), isNull(storyQuestions.printedIn)))
  return 'done'
}

export async function setDeclined(
  db: ExtensionDb,
  bookId: string,
  questionId: string,
  declined: boolean,
  now: Date,
  /** From the printed page, which knows only what was printed. */
  printedOnly = false,
): Promise<boolean> {
  const changed = await db
    .update(storyQuestions)
    .set({ declinedAt: declined ? now : null })
    .where(
      and(
        eq(storyQuestions.id, questionId),
        eq(storyQuestions.bookId, bookId),
        printedOnly ? isNotNull(storyQuestions.printedIn) : undefined,
      ),
    )
    .returning({ id: storyQuestions.id })
  return changed.length > 0
}

/** The question a month's gazette carries, or the next one when none is printed in it yet. */
export async function questionFor(
  db: ExtensionDb,
  book: StoryBookRow,
  issueId: string,
): Promise<StoryQuestionRow | null> {
  const rows = await questionsOf(db, book.id)
  const printed = rows.find((row) => row.printedIn === issueId)
  if (printed) return printed
  return book.asking ? (rows.find(toCome) ?? null) : null
}

/**
 * It is with the printer: from here on it is that month's, and is not changed.
 * True when it became so now, and was not already.
 */
export async function markPrinted(
  db: ExtensionDb,
  questionId: string,
  issueId: string,
): Promise<boolean> {
  const marked = await db
    .update(storyQuestions)
    .set({ printedIn: issueId })
    .where(
      and(
        eq(storyQuestions.id, questionId),
        isNull(storyQuestions.printedIn),
        // Two people posting the same month at once: the first one's stands.
        sql`not exists (select 1 from story_questions as other where other.book_id = ${storyQuestions.bookId} and other.printed_in = ${issueId})`,
      ),
    )
    .returning({ id: storyQuestions.id })
  return marked.length > 0
}

/**
 * What someone with the printed page is shown: the question of the month on it
 * or, when the code was typed and does not say, the last two, newest first.
 */
export async function questionsPrinted(
  db: ExtensionDb,
  bookId: string,
  issueId: string | null,
): Promise<StoryQuestionRow[]> {
  const rows = (await questionsOf(db, bookId)).filter((row) => row.printedIn)
  const theirs = rows.find((row) => row.printedIn === issueId)
  if (theirs) return [theirs]
  return rows.sort((a, b) => b.printedIn!.localeCompare(a.printedIn!)).slice(0, 2)
}
