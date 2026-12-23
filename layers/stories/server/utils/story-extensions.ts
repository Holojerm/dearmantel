// What stories add to an account. What somebody told as themself, with an
// account, is theirs, and goes when they delete it. What they recorded of
// someone else is not: it stays with the family, without their name.

import { and, asc, count, eq, inArray, lt, ne, sql } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { deletedAccounts } from '#layers/print/server/utils/gift-purge'
import { registerPostPersonMover } from '#layers/print/server/utils/post-person-joins'
import { roomMembers } from '#layers/room/server/utils/room-families'
import { keepPostPeopleWith } from '#layers/room/server/utils/room-post-people'
import {
  registerAccountContributor,
  registerPurgeContributor,
  type ExtensionDb,
} from '#server/utils/extensions'
import { logEvent } from '#server/utils/log'

import type { StoryCare } from '../../shared/utils/questions'
import { STORY_NOBODY_DAYS } from '../../shared/utils/story-types'
import type { StoryBookRow } from '../db/schema'
import { deleteAnswer, purgeAnswers, type StoryStore } from './story-answers'
import { dropEditions, purgeEditions } from './story-editions'

const { storyAnswers, storyBooks, storyEditions, storyQuestions, storyWords } = tables

/** One person's own stories, in the copy of their data. The recordings are saved from the room. */
export interface AccountExportStories {
  familyId: string
  /** What the family chose not to ask about. It is theirs to know. */
  notAskedAbout: StoryCare
  questions: { text: string; printedIn: string | null; declined: boolean }[]
  answers: {
    question: string | null
    toldOn: string
    kind: string
    seconds: number
    /** Every version that was written down, the first one first. */
    words: { version: number; source: string; text: string }[]
  }[]
}

declare module '#server/utils/extensions' {
  interface AccountExportSections {
    stories: AccountExportStories[]
  }
}

const booksToldBy = (db: ExtensionDb, userId: string) =>
  db.select().from(storyBooks).where(eq(storyBooks.tellerId, userId))

/** A book with every answer in it, and every file. */
export async function deleteBook(
  db: ExtensionDb,
  store: StoryStore,
  book: StoryBookRow,
): Promise<void> {
  await dropEditions(db, store, book)
  const answers = await db.select().from(storyAnswers).where(eq(storyAnswers.bookId, book.id))
  for (const answer of answers) await deleteAnswer(db, store, answer)
  // And whatever no row names any more.
  await store.removeUnder(`stories/${book.familyId}/${book.id}/`)
  await db.batch([
    db.delete(storyQuestions).where(eq(storyQuestions.bookId, book.id)),
    db.delete(storyBooks).where(eq(storyBooks.id, book.id)),
  ])
}

export function registerStoryExtensions(store: StoryStore): void {
  registerAccountContributor({
    key: 'stories',
    async countForDeletion(db, userId) {
      const [row] = await db
        .select({ total: count() })
        .from(storyAnswers)
        .innerJoin(storyBooks, eq(storyBooks.id, storyAnswers.bookId))
        .where(and(eq(storyBooks.tellerId, userId), eq(storyAnswers.state, 'given')))
      return row?.total ?? 0
    },
    async beforeDeletion(db, userId) {
      for (const book of await booksToldBy(db, userId)) {
        // One that fails is found again by the nightly sweep below.
        await deleteBook(db, store, book).catch((error: unknown) =>
          logEvent('error', 'story_book_delete_failed', { error: String(error) }),
        )
      }
    },
    deletionStatements: (db, userId) => [
      db.update(storyBooks).set({ caretakerId: null }).where(eq(storyBooks.caretakerId, userId)),
      db.update(storyQuestions).set({ askedBy: null }).where(eq(storyQuestions.askedBy, userId)),
      db.update(storyAnswers).set({ recordedBy: null }).where(eq(storyAnswers.recordedBy, userId)),
      db.update(storyAnswers).set({ awayBy: null }).where(eq(storyAnswers.awayBy, userId)),
      db.update(storyWords).set({ byUser: null }).where(eq(storyWords.byUser, userId)),
      db.update(storyWords).set({ checkedBy: null }).where(eq(storyWords.checkedBy, userId)),
      db.update(storyEditions).set({ madeBy: null }).where(eq(storyEditions.madeBy, userId)),
    ],
    async exportSection(db, userId) {
      const books = await booksToldBy(db, userId)
      return Promise.all(books.map((book) => exportBook(db, book)))
    },
  })

  registerPurgeContributor({
    key: 'storyAnswers',
    run: (db, options) => purgeAnswers(db, store, new Date(options.now ?? Date.now())),
  })
  registerPurgeContributor({
    key: 'storyEditions',
    run: (db, options) => purgeEditions(db, store, new Date(options.now ?? Date.now())),
  })
  // Of an account deleted where these tables were not known (norandel shares the
  // database and may run older code), or whose files could not be removed then.
  registerPurgeContributor({
    key: 'storyBooksOfNobody',
    async run(db) {
      const books = await db
        .select()
        .from(storyBooks)
        .where(inArray(storyBooks.tellerId, deletedAccounts(db)))
        .limit(10)
      for (const book of books) await deleteBook(db, store, book)
      return { count: books.length, truncated: books.length === 10 }
    },
  })

  registerPurgeContributor({
    key: 'storyBooksOfNoFamily',
    run: (db, options) => purgeLeftBooks(db, store, new Date(options.now ?? Date.now())),
  })

  // Someone with no account whose stories are kept is not swept away, whether
  // or not anyone pays for their gazette.
  keepPostPeopleWith((db) => db.select({ id: storyBooks.tellerId }).from(storyBooks))
  // When they join the family, their stories are theirs. A book they already
  // have as a member stays, and so does this one, under the old id.
  registerPostPersonMover({
    async holds(db, id) {
      const [book] = await db
        .select({ id: storyBooks.id })
        .from(storyBooks)
        .where(eq(storyBooks.tellerId, id))
      return book ? 'the stories you told them, which you can hear, change and take back' : null
    },
    move: (db, from, to) => [
      db
        .update(storyBooks)
        .set({ tellerId: to })
        .where(
          and(
            eq(storyBooks.tellerId, from),
            ne(storyBooks.tellerId, to),
            sql`not exists (select 1 from story_books as other where other.family_id = story_books.family_id and other.teller_id = ${to})`,
          ),
        ),
    ],
  })
}

const DAY = 24 * 60 * 60 * 1000
const FAMILIES_AT_ONCE = 100

/**
 * The stories of a family that nobody is in any more. No page can reach them
 * then, so they are deleted once it has been so for STORY_NOBODY_DAYS. The rest
 * are looked at in turn, the longest ago first.
 */
export async function purgeLeftBooks(
  db: ExtensionDb,
  store: StoryStore,
  now: Date,
): Promise<{ count: number; truncated: boolean }> {
  const due = await db
    .select()
    .from(storyBooks)
    .where(lt(storyBooks.lookedAt, new Date(now.getTime() - DAY / 2)))
    .orderBy(asc(storyBooks.lookedAt))
    .limit(FAMILIES_AT_ONCE)
  let deleted = 0
  for (const book of due) {
    const nobody = (await roomMembers(db, book.familyId)).length === 0
    const since = nobody ? (book.nobodySince ?? now) : null
    if (since && now.getTime() - since.getTime() >= STORY_NOBODY_DAYS * DAY) {
      await deleteBook(db, store, book)
      deleted += 1
      continue
    }
    await db
      .update(storyBooks)
      .set({ nobodySince: since, lookedAt: now })
      .where(eq(storyBooks.id, book.id))
  }
  return { count: deleted, truncated: due.length === FAMILIES_AT_ONCE }
}

async function exportBook(db: ExtensionDb, book: StoryBookRow): Promise<AccountExportStories> {
  const questions = await db
    .select()
    .from(storyQuestions)
    .where(eq(storyQuestions.bookId, book.id))
    .orderBy(storyQuestions.position)
  const answers = await db
    .select()
    .from(storyAnswers)
    .where(and(eq(storyAnswers.bookId, book.id), ne(storyAnswers.state, 'open')))
    .orderBy(storyAnswers.toldOn, storyAnswers.createdAt)
  const words = await db
    .select()
    .from(storyWords)
    .where(
      inArray(
        storyWords.answerId,
        db
          .select({ id: storyAnswers.id })
          .from(storyAnswers)
          .where(eq(storyAnswers.bookId, book.id)),
      ),
    )
    .orderBy(storyWords.version)
  return {
    familyId: book.familyId,
    notAskedAbout: book.care,
    questions: questions.map((row) => ({
      text: row.text,
      printedIn: row.printedIn,
      declined: row.declinedAt !== null,
    })),
    answers: answers.map((row) => ({
      question: row.question,
      toldOn: row.toldOn,
      kind: row.kind,
      seconds: row.seconds,
      words: words
        .filter((one) => one.answerId === row.id)
        .map((one) => ({
          version: one.version,
          source: one.source,
          text: one.sentences.map((sentence) => sentence.text).join('\n'),
        })),
    })),
  }
}
