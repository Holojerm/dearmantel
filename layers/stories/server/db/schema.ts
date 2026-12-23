import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import type { BookProblem } from '../../shared/utils/book-types'
import type { StoryCare } from '../../shared/utils/questions'
import type { StoryBookPlan, StorySentence } from '../../shared/utils/story-types'

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID())
const createdAt = () =>
  integer('created_at', { mode: 'timestamp' })
    .$defaultFn(() => new Date())
    .notNull()
const at = (name: string) => integer(name, { mode: 'timestamp' })

// A family's stories: what one person told them, in that person's own voice or
// hand. Part of the family room: it is not encrypted, every row names its
// family, and no row refers to a letter.

/** One person's book, in one family. */
export const storyBooks = sqliteTable(
  'story_books',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    // A member, or someone who only gets post (`room_post_people`). It moves with
    // them when they join (server/plugins/stories.ts).
    tellerId: text('teller_id').notNull(),
    // What the sheet, the page at /tell and the book call them.
    name: text('name').notNull(),
    // The member who looks after it. Null once they have left or are gone: any
    // member may then take it on.
    caretakerId: text('caretaker_id'),
    // Printed on their own sheet, so it is kept as it is. It opens one question and
    // lets an answer be left; it reads nothing. Null: nobody can use one.
    code: text('code').unique(),
    care: text('care', { mode: 'json' }).$type<StoryCare>().notNull(),
    // False: no more questions, for whatever reason. Nobody is asked for one.
    asking: integer('asking', { mode: 'boolean' }).notNull().default(true),
    title: text('title').notNull().default(''),
    dedication: text('dedication').notNull().default(''),
    // Which answers go in the printed book, in what order, with which photos.
    plan: text('plan', { mode: 'json' }).$type<StoryBookPlan>(),
    // Set by the nightly sweep when it finds nobody in the family, and cleared
    // when somebody is: then nobody can hear these, or ask for them to be deleted.
    nobodySince: integer('nobody_since', { mode: 'timestamp' }),
    lookedAt: integer('looked_at', { mode: 'timestamp' })
      .$defaultFn(() => new Date())
      .notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('story_books_teller_idx').on(table.familyId, table.tellerId),
    index('story_books_teller_only_idx').on(table.tellerId),
    index('story_books_caretaker_idx').on(table.caretakerId),
    index('story_books_looked_idx').on(table.lookedAt),
  ],
)

/** The questions of a book, in the order they are to be asked. */
export const storyQuestions = sqliteTable(
  'story_questions',
  {
    id: id(),
    bookId: text('book_id').notNull(),
    familyId: text('family_id').notNull(),
    position: integer('position').notNull(),
    // From the set (shared/utils/questions.ts), or null for one the family wrote.
    libraryId: text('library_id'),
    // The words as asked: a question changed in the set later is not changed here.
    text: text('text').notNull(),
    help: text('help'),
    askedBy: text('asked_by'),
    // The gazette it is printed in, 'YYYY-MM'. From then it is not changed.
    printedIn: text('printed_in'),
    // "Not this one." It can be undone, and nobody is told why.
    declinedAt: at('declined_at'),
    createdAt: createdAt(),
  },
  (table) => [
    index('story_questions_book_idx').on(table.bookId, table.position),
    index('story_questions_asked_by_idx').on(table.askedBy),
    // One question to a book in a month's gazette, whoever prints it.
    uniqueIndex('story_questions_month_idx').on(table.bookId, table.printedIn),
    // Nor the same question from the set twice.
    uniqueIndex('story_questions_library_idx').on(table.bookId, table.libraryId),
  ],
)

/** One answer: spoken, typed, or a page written by hand. */
export const storyAnswers = sqliteTable(
  'story_answers',
  {
    id: id(),
    bookId: text('book_id').notNull(),
    familyId: text('family_id').notNull(),
    // Null when they told something else.
    questionId: text('question_id'),
    question: text('question'),
    kind: text('kind', { enum: ['voice', 'typed', 'page'] }).notNull(),
    how: text('how', { enum: ['alone', 'with', 'added'] }).notNull(),
    // The member who recorded or added it. Null for themself, and once that
    // account is gone: `how` still says that somebody was there.
    recordedBy: text('recorded_by'),
    // Told by the printed code: a mark made from the device's own key, and the
    // code it was begun with. Once that code is not the book's, nothing is added.
    deviceKey: text('device_key'),
    code: text('code'),
    // When they pressed "Yes, record me".
    agreedAt: at('agreed_at'),
    state: text('state', { enum: ['open', 'given', 'away'] }).notNull(),
    givenAt: at('given_at'),
    // The day it was told, 'YYYY-MM-DD', where they told it.
    toldOn: text('told_on').notNull(),
    seconds: integer('seconds').notNull().default(0),
    // The photograph of a page they wrote.
    pageKey: text('page_key'),
    pageWidth: integer('page_width'),
    pageHeight: integer('page_height'),
    awayBy: text('away_by'),
    // Taken back by the person themself: the family is not told it was there.
    awayByTeller: integer('away_by_teller', { mode: 'boolean' }).notNull().default(false),
    awayAt: at('away_at'),
    createdAt: createdAt(),
  },
  (table) => [
    index('story_answers_book_idx').on(table.bookId, table.state, table.toldOn),
    index('story_answers_state_idx').on(table.state, table.createdAt),
    index('story_answers_recorded_idx').on(table.recordedBy),
    index('story_answers_device_idx').on(table.deviceKey),
  ],
)

/**
 * A recording is one part for each time the recorder was started, in order, and
 * each is a file that plays by itself. While a part is being told it is pieces
 * under its own prefix; closing it joins them into one file.
 */
export const storyParts = sqliteTable(
  'story_parts',
  {
    id: id(),
    answerId: text('answer_id').notNull(),
    familyId: text('family_id').notNull(),
    position: integer('position').notNull(),
    type: text('type').notNull(),
    // Pieces received, with none missing before the last.
    pieces: integer('pieces').notNull().default(0),
    bytes: integer('bytes').notNull().default(0),
    seconds: integer('seconds').notNull().default(0),
    // False when the recorder heard nothing at all: a machine invents words for
    // silence, so such a part is never sent to one.
    heard: integer('heard', { mode: 'boolean' }).notNull().default(true),
    // Set once it is one file.
    storageKey: text('storage_key'),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('story_parts_answer_idx').on(table.answerId, table.position)],
)

/**
 * The words, written down. Every version is kept: what a machine heard is
 * never overwritten by what a person put right.
 */
export const storyWords = sqliteTable(
  'story_words',
  {
    id: id(),
    answerId: text('answer_id').notNull(),
    familyId: text('family_id').notNull(),
    version: integer('version').notNull(),
    sentences: text('sentences', { mode: 'json' }).$type<StorySentence[]>().notNull(),
    source: text('source', { enum: ['machine', 'person'] }).notNull(),
    byUser: text('by_user'),
    byTeller: integer('by_teller', { mode: 'boolean' }).notNull().default(false),
    // Someone listened and said these are the words. Only then can they be printed.
    checkedAt: at('checked_at'),
    checkedBy: text('checked_by'),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('story_words_version_idx').on(table.answerId, table.version),
    index('story_words_by_idx').on(table.byUser),
  ],
)

/** A printed book as it was made: which answers, and the two files, kept a week. */
export const storyEditions = sqliteTable(
  'story_editions',
  {
    id: id(),
    bookId: text('book_id').notNull(),
    familyId: text('family_id').notNull(),
    madeBy: text('made_by'),
    pages: integer('pages').notNull(),
    problems: text('problems', { mode: 'json' }).$type<BookProblem[]>().notNull(),
    insideKey: text('inside_key').notNull(),
    coverKey: text('cover_key').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('story_editions_book_idx').on(table.bookId),
    index('story_editions_created_idx').on(table.createdAt),
  ],
)

export type StoryBookRow = typeof storyBooks.$inferSelect
export type StoryQuestionRow = typeof storyQuestions.$inferSelect
export type StoryAnswerRow = typeof storyAnswers.$inferSelect
export type StoryPartRow = typeof storyParts.$inferSelect
export type StoryWordsRow = typeof storyWords.$inferSelect
export type StoryEditionRow = typeof storyEditions.$inferSelect
