// Someone's words, written down beside their recording. A version is never
// changed: putting something right makes the next one, so what a machine first
// heard can always be read. Nobody tidies: the pages say to put down what was
// said, not what was meant, and no machine edits a word.
//
// Two things are kept here and not only on the page. A sentence the person put
// right themself is not changed by anyone else. And words nobody has listened
// to and stood behind (`checked_at`) are never printed in the book.

import { and, desc, eq, isNull } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { ExtensionDb } from '#server/utils/extensions'

import type { StorySentence } from '../../shared/utils/story-types'
import type { StoryAnswerRow, StoryWordsRow } from '../db/schema'

const { storyWords } = tables

export const wordsOf = (db: ExtensionDb, answerId: string): Promise<StoryWordsRow[]> =>
  db
    .select()
    .from(storyWords)
    .where(eq(storyWords.answerId, answerId))
    .orderBy(desc(storyWords.version))

/**
 * The sentences to keep, with `hers` where it belongs. The page never says
 * which are theirs: it is worked out from the version before. Null when someone
 * else has changed or dropped one that is.
 */
export function nextSentences(
  before: StorySentence[],
  after: Omit<StorySentence, 'hers'>[],
  byTeller: boolean,
): StorySentence[] | null {
  const plain = after.map(({ text, at, para }) => ({ text, at, ...(para ? { para } : {}) }))
  if (byTeller) {
    const kept = new Map(before.map((one) => [one.text, one.hers === true]))
    return plain.map((one) => (kept.get(one.text) === false ? one : { ...one, hers: true }))
  }
  // Theirs are still there, word for word and in order, whatever is around them.
  const theirs = before.filter((one) => one.hers).map((one) => one.text)
  let at = 0
  const next = plain.map((one): StorySentence => {
    if (at >= theirs.length || one.text !== theirs[at]) return one
    at += 1
    return { ...one, hers: true }
  })
  return at === theirs.length ? next : null
}

export type WriteWordsResult =
  | { status: 'saved'; version: number }
  | { status: 'changed-since' | 'theirs' | 'not-given' }

export async function writeWords(
  db: ExtensionDb,
  answer: StoryAnswerRow,
  who: { userId: string; teller: boolean },
  input: {
    /** The version these were made from: 0 when there were none. */
    base: number
    sentences: Omit<StorySentence, 'hers'>[]
    checked: boolean
  },
  now: Date,
): Promise<WriteWordsResult> {
  if (answer.state !== 'given') return { status: 'not-given' }
  const [latest] = await wordsOf(db, answer.id)
  if ((latest?.version ?? 0) !== input.base) return { status: 'changed-since' }
  const sentences = nextSentences(latest?.sentences ?? [], input.sentences, who.teller)
  if (!sentences) return { status: 'theirs' }
  const version = input.base + 1
  const saved = await db
    .insert(storyWords)
    .values({
      answerId: answer.id,
      familyId: answer.familyId,
      version,
      sentences,
      source: 'person',
      byUser: who.userId,
      byTeller: who.teller,
      checkedAt: input.checked ? now : null,
      checkedBy: input.checked ? who.userId : null,
      createdAt: now,
    })
    // Two people saving at once: the second is told, and loses nothing it has on the page.
    .onConflictDoNothing()
    .returning({ id: storyWords.id })
  return saved.length ? { status: 'saved', version } : { status: 'changed-since' }
}

/** "These are Rose's words": somebody listened to the recording and stands behind them. */
export async function checkWords(
  db: ExtensionDb,
  answer: StoryAnswerRow,
  version: number,
  userId: string,
  now: Date,
): Promise<'checked' | 'changed-since'> {
  const [latest] = await wordsOf(db, answer.id)
  if (!latest || latest.version !== version) return 'changed-since'
  await db
    .update(storyWords)
    .set({ checkedAt: now, checkedBy: userId })
    .where(and(eq(storyWords.id, latest.id), isNull(storyWords.checkedAt)))
  return 'checked'
}

/** What a machine heard. Only where nobody has written anything down yet. */
export async function writeHeard(
  db: ExtensionDb,
  answer: StoryAnswerRow,
  sentences: StorySentence[],
  now: Date,
): Promise<boolean> {
  if (answer.state !== 'given' || !sentences.length) return false
  const saved = await db
    .insert(storyWords)
    .values({
      answerId: answer.id,
      familyId: answer.familyId,
      version: 1,
      sentences,
      source: 'machine',
      createdAt: now,
    })
    .onConflictDoNothing()
    .returning({ id: storyWords.id })
  return saved.length > 0
}
