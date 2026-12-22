// What a family sees of someone's answers: those that were given, newest
// first, each with its words. One a member took away is still listed, saying who
// did, for as long as it can be put back. One the person took back themself is
// not there at all.

import { and, desc, eq, inArray, or, sql } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { roomMembers } from '#layers/room/server/utils/room-families'
import type { ExtensionDb } from '#server/utils/extensions'

import { STORY_AWAY_DAYS, type StoryAnswerView } from '../../shared/utils/story-types'
import type { StoryAnswerRow, StoryBookRow, StoryWordsRow } from '../db/schema'

const { storyAnswers, storyParts, storyQuestions, storyWords } = tables
const DAY = 24 * 60 * 60 * 1000

export async function givenAnswers(db: ExtensionDb, bookId: string): Promise<StoryAnswerRow[]> {
  return db
    .select()
    .from(storyAnswers)
    .where(and(eq(storyAnswers.bookId, bookId), eq(storyAnswers.state, 'given')))
    .orderBy(desc(storyAnswers.toldOn), desc(storyAnswers.createdAt), desc(storyAnswers.id))
}

/** Subqueries, not lists of ids: a book of years has more answers than a statement takes. */
const inBook = (db: ExtensionDb, bookId: string) =>
  db
    .select({ id: storyAnswers.id })
    .from(storyAnswers)
    .where(and(eq(storyAnswers.bookId, bookId), eq(storyAnswers.state, 'given')))

export async function answerViews(
  db: ExtensionDb,
  book: StoryBookRow,
  viewer: { userId: string },
): Promise<StoryAnswerView[]> {
  const mine = book.tellerId === viewer.userId
  const rows = await db
    .select()
    .from(storyAnswers)
    .where(and(eq(storyAnswers.bookId, book.id), inArray(storyAnswers.state, ['given', 'away'])))
    .orderBy(desc(storyAnswers.toldOn), desc(storyAnswers.createdAt), desc(storyAnswers.id))
  const shown = rows.filter((row) => row.state === 'given' || mine || !row.awayByTeller)
  const parts = await db
    .select()
    .from(storyParts)
    .where(inArray(storyParts.answerId, inBook(db, book.id)))
    .orderBy(storyParts.position)
  const words = await db
    .select()
    .from(storyWords)
    .where(
      and(
        inArray(storyWords.answerId, inBook(db, book.id)),
        // The first, which may be what a machine heard, and the last. A book of
        // years with every version between would not fit in memory.
        or(
          eq(storyWords.version, 1),
          sql`${storyWords.version} = (select max(other.version) from story_words as other where other.answer_id = ${storyWords.answerId})`,
        ),
      ),
    )
    .orderBy(desc(storyWords.version))
  const questions = await db
    .select({ id: storyQuestions.id, askedBy: storyQuestions.askedBy })
    .from(storyQuestions)
    .where(eq(storyQuestions.bookId, book.id))
  const names = new Map(
    (await roomMembers(db, book.familyId)).map((member) => [member.id, member.name]),
  )
  const name = (id: string | null) => (id && names.get(id)) || null
  const askers = new Map(questions.map((one) => [one.id, one.askedBy]))

  return shown.map((row) => {
    const versions = words.filter((one) => one.answerId === row.id)
    const latest = versions[0] ?? null
    const heard = versions.at(-1)
    return {
      id: row.id,
      question: row.question,
      askedBy: name((row.questionId && askers.get(row.questionId)) || null),
      kind: row.kind,
      how: row.how,
      by: name(row.recordedBy),
      toldOn: row.toldOn,
      parts:
        row.state === 'given'
          ? parts
              .filter((part) => part.answerId === row.id)
              .map(({ id, seconds }) => ({ id, seconds }))
          : [],
      page: row.state === 'given' && row.pageKey !== null,
      // Taken away means out of sight, to whoever can put it back too.
      words: row.state === 'given' && latest ? wordsView(latest, name, book.name) : null,
      machine:
        row.state === 'given' && heard?.source === 'machine' && heard !== latest
          ? heard.sentences.map((one) => one.text)
          : null,
      away:
        row.state === 'away' && row.awayAt
          ? {
              by: row.awayByTeller ? book.name : name(row.awayBy),
              until: new Date(row.awayAt.getTime() + STORY_AWAY_DAYS * DAY).toISOString(),
            }
          : null,
    }
  })
}

const wordsView = (
  row: StoryWordsRow,
  name: (id: string | null) => string | null,
  her: string,
) => ({
  version: row.version,
  sentences: row.sentences,
  source: row.source,
  // With the printed code: most likely them, and nobody has said so yet.
  byCode: row.byTeller && row.byUser === null,
  by: row.byTeller ? her : name(row.byUser),
  at: row.createdAt.toISOString(),
  // A name that is gone still means that somebody checked.
  checkedBy: row.checkedAt
    ? (name(row.checkedBy) ?? (row.byTeller && row.checkedBy === row.byUser ? her : ''))
    : null,
})
