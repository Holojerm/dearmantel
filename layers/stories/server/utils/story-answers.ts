// What someone tells, from the first word to the day it is deleted.
//
// An answer is `open` while it is being told: only the device or the member
// telling it can hear it or go on with it, and after seven days it is gone.
// `given`: the family has it. `away`: taken back, for thirty days in which it
// can be put back, since the voice of someone who has died cannot be recorded
// again. What the person took back themself is not shown to the family at all.
//
// A recording is parts, one for each time the recorder was started, and a part
// arrives in pieces a few seconds long. Pieces are kept in order and joined
// when the part is closed, so a phone that dies loses the last few seconds.

import { and, asc, count, eq, gte, inArray, isNotNull, isNull, lt, or, sum } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { ExtensionDb } from '#server/utils/extensions'
import { sha256Hex } from '#server/utils/hash'

import {
  STORY_ANSWER_BYTES_MAX,
  STORY_ANSWER_SECONDS_MAX,
  STORY_AWAY_DAYS,
  STORY_CODE_ANSWERS_A_DAY,
  STORY_CODE_SECONDS_A_DAY,
  STORY_DEVICE_DAYS,
  STORY_FAMILY_SECONDS_A_DAY,
  STORY_OPEN_DAYS,
  STORY_PARTS_MAX,
  STORY_PIECE_SECONDS,
  STORY_SOUND_BYTES_MIN,
  type StoryAudioType,
} from '../../shared/utils/story-types'
import type { StoryAnswerRow, StoryBookRow, StoryPartRow } from '../db/schema'

const { storyAnswers, storyBooks, storyParts, storyQuestions, storyWords } = tables
const DAY = 24 * 60 * 60 * 1000

/** Object storage, as much of it as stories need. */
export interface StoryStore {
  get(key: string): Promise<Uint8Array | null>
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>
  remove(keys: string[]): Promise<void>
  /** Everything whose key begins with this, whether or not a row still names it. */
  removeUnder(prefix: string): Promise<void>
}

/**
 * Who is telling. `device`: by the printed code, known only by the key in its
 * cookie. `teller`: the person themself, signed in. `member`: someone in the
 * family, with them or adding what they wrote.
 */
export type StoryWho =
  | { as: 'device'; key: string }
  | { as: 'teller'; userId: string }
  | { as: 'member'; userId: string }

/** What a device's key is kept as. */
export const deviceMark = (key: string) => sha256Hex(`story:${key}`)

export const answerPrefix = (answer: Pick<StoryAnswerRow, 'familyId' | 'bookId' | 'id'>) =>
  `stories/${answer.familyId}/${answer.bookId}/${answer.id}`
export const pieceKey = (prefix: string, partId: string, index: number) =>
  `${prefix}/${partId}/${String(index).padStart(4, '0')}`

export async function findAnswer(
  db: ExtensionDb,
  bookId: string,
  answerId: string,
): Promise<StoryAnswerRow | null> {
  const [answer] = await db
    .select()
    .from(storyAnswers)
    .where(and(eq(storyAnswers.id, answerId), eq(storyAnswers.bookId, bookId)))
  return answer ?? null
}

/** The same by its id alone, with its book: for a device, whose key says whether it may. */
export async function findToldAnswer(
  db: ExtensionDb,
  answerId: string,
): Promise<{ answer: StoryAnswerRow; book: StoryBookRow } | null> {
  const [found] = await db
    .select({ answer: storyAnswers, book: storyBooks })
    .from(storyAnswers)
    .innerJoin(storyBooks, eq(storyBooks.id, storyAnswers.bookId))
    .where(eq(storyAnswers.id, answerId))
  return found ?? null
}

export const partsOf = (db: ExtensionDb, answerId: string): Promise<StoryPartRow[]> =>
  db
    .select()
    .from(storyParts)
    .where(eq(storyParts.answerId, answerId))
    .orderBy(asc(storyParts.position))

/** Whether this is whoever told it, or was there: the only ones an open answer exists for. */
export async function isTheirs(answer: StoryAnswerRow, who: StoryWho, now: Date): Promise<boolean> {
  if (who.as !== 'device') {
    return answer.recordedBy === who.userId || (who.as === 'teller' && answer.how === 'alone')
  }
  // Counted again from when it was taken back, so that can always be undone.
  const since = Math.max(answer.createdAt.getTime(), answer.awayAt?.getTime() ?? 0)
  return (
    !!answer.deviceKey &&
    now.getTime() - since < STORY_DEVICE_DAYS * DAY &&
    answer.deviceKey === (await deviceMark(who.key))
  )
}

/** False once the code on the page it was told with has been changed or stopped. */
export const codeStands = (answer: StoryAnswerRow, book: Pick<StoryBookRow, 'code'>): boolean =>
  !answer.deviceKey || (answer.code !== null && answer.code === book.code)

export type StartAnswerResult =
  | { status: 'started'; answer: StoryAnswerRow }
  | { status: 'no-question' | 'enough-today' }

export async function startAnswer(
  db: ExtensionDb,
  book: StoryBookRow,
  who: StoryWho,
  input: { questionId: string | null; kind: 'voice' | 'typed' | 'page'; toldOn: string },
  now: Date,
): Promise<StartAnswerResult> {
  const byCode = who.as === 'device'
  if (await enoughToday(db, book.id, byCode, now)) return { status: 'enough-today' }
  const [question] = input.questionId
    ? await db
        .select()
        .from(storyQuestions)
        .where(and(eq(storyQuestions.id, input.questionId), eq(storyQuestions.bookId, book.id)))
    : [null]
  if (input.questionId && !question) return { status: 'no-question' }
  const [answer] = await db
    .insert(storyAnswers)
    .values({
      bookId: book.id,
      familyId: book.familyId,
      questionId: question?.id ?? null,
      question: question?.text ?? null,
      kind: input.kind,
      how: who.as !== 'member' ? 'alone' : input.kind === 'voice' ? 'with' : 'added',
      recordedBy: who.as === 'member' ? who.userId : null,
      deviceKey: who.as === 'device' ? await deviceMark(who.key) : null,
      code: byCode ? book.code : null,
      agreedAt: input.kind === 'voice' ? now : null,
      state: 'open',
      toldOn: input.toldOn,
      createdAt: now,
    })
    .returning()
  return { status: 'started', answer: answer! }
}

/** What was told for a book since a day before `now`: by its code, or by the family. */
const lately = (bookId: string, byCode: boolean, now: Date) =>
  and(
    eq(storyAnswers.bookId, bookId),
    byCode ? isNotNull(storyAnswers.deviceKey) : isNull(storyAnswers.deviceKey),
    gte(storyAnswers.createdAt, new Date(now.getTime() - DAY)),
  )

/** By what arrived, not by the time a device says it took. */
async function enoughRecorded(
  db: ExtensionDb,
  bookId: string,
  byCode: boolean,
  now: Date,
): Promise<boolean> {
  const [told] = await db
    .select({ pieces: sum(storyParts.pieces) })
    .from(storyParts)
    .innerJoin(storyAnswers, eq(storyAnswers.id, storyParts.answerId))
    .where(lately(bookId, byCode, now))
  const most = byCode ? STORY_CODE_SECONDS_A_DAY : STORY_FAMILY_SECONDS_A_DAY
  return Number(told?.pieces ?? 0) * STORY_PIECE_SECONDS >= most
}

/** Whoever holds the page can record so much in a day, however many devices they use. */
async function enoughToday(
  db: ExtensionDb,
  bookId: string,
  byCode: boolean,
  now: Date,
): Promise<boolean> {
  if (byCode) {
    const [answers] = await db
      .select({ total: count() })
      .from(storyAnswers)
      .where(lately(bookId, true, now))
    if ((answers?.total ?? 0) >= STORY_CODE_ANSWERS_A_DAY) return true
  }
  return enoughRecorded(db, bookId, byCode, now)
}

export type PartResult =
  | { status: 'ready'; part: StoryPartRow }
  | { status: 'not-open' | 'too-much' }

export async function startPart(
  db: ExtensionDb,
  answer: StoryAnswerRow,
  input: { position: number; type: StoryAudioType },
): Promise<PartResult> {
  if (answer.state !== 'open' || answer.kind !== 'voice') return { status: 'not-open' }
  if (input.position >= STORY_PARTS_MAX) return { status: 'too-much' }
  // Asked for again after a lost answer: the same part.
  await db
    .insert(storyParts)
    .values({ answerId: answer.id, familyId: answer.familyId, ...input })
    .onConflictDoNothing()
  const [part] = await db
    .select()
    .from(storyParts)
    .where(and(eq(storyParts.answerId, answer.id), eq(storyParts.position, input.position)))
  return part ? { status: 'ready', part } : { status: 'not-open' }
}

/** `wait`: a piece before this one has not arrived. Its number is what to send next. */
export type PieceResult =
  | { status: 'kept' }
  | { status: 'wait'; next: number }
  | { status: 'not-open' | 'too-much' }

export async function addPiece(
  db: ExtensionDb,
  store: StoryStore,
  answer: StoryAnswerRow,
  partId: string,
  index: number,
  bytes: Uint8Array,
): Promise<PieceResult> {
  if (answer.state !== 'open') return { status: 'not-open' }
  const parts = await partsOf(db, answer.id)
  const part = parts.find((row) => row.id === partId)
  if (!part || part.storageKey) return { status: 'not-open' }
  if (index < part.pieces) return { status: 'kept' }
  if (index > part.pieces) return { status: 'wait', next: part.pieces }
  const total = parts.reduce((all, row) => all + row.bytes, bytes.length)
  if (total > STORY_ANSWER_BYTES_MAX) return { status: 'too-much' }
  // A few pieces over: the recorder stops by its own clock, and a phone's is not exact.
  const pieces = parts.reduce((all, row) => all + row.pieces, 0)
  if (pieces >= STORY_ANSWER_SECONDS_MAX / STORY_PIECE_SECONDS + STORY_PARTS_MAX) {
    return { status: 'too-much' }
  }
  // Asked of every piece: many answers could be begun before any is long.
  if (await enoughRecorded(db, answer.bookId, answer.deviceKey !== null, answer.createdAt)) {
    return { status: 'too-much' }
  }
  await store.put(pieceKey(answerPrefix(answer), part.id, index), bytes, part.type)
  await db
    .update(storyParts)
    .set({ pieces: index + 1, bytes: part.bytes + bytes.length })
    // The same piece sent twice at once counts once.
    .where(and(eq(storyParts.id, part.id), eq(storyParts.pieces, index)))
  return { status: 'kept' }
}

/** Joins the pieces of a part into one file that plays by itself. */
export async function closePart(
  db: ExtensionDb,
  store: StoryStore,
  answer: StoryAnswerRow,
  partId: string,
  input: { seconds: number; heard: boolean },
): Promise<'closed' | 'empty' | 'not-open'> {
  if (answer.state !== 'open') return 'not-open'
  const part = (await partsOf(db, answer.id)).find((row) => row.id === partId)
  if (!part) return 'not-open'
  if (part.storageKey) return 'closed'
  const prefix = answerPrefix(answer)
  const keys = Array.from({ length: part.pieces }, (_, index) => pieceKey(prefix, part.id, index))
  if (part.bytes < STORY_SOUND_BYTES_MIN) {
    await db.delete(storyParts).where(eq(storyParts.id, part.id))
    await store.remove(keys)
    return 'empty'
  }
  const whole = new Uint8Array(part.bytes)
  let at = 0
  for (const key of keys) {
    const piece = await store.get(key)
    // Never join around a hole: what follows it would not play.
    if (!piece || at + piece.length > whole.length) throw new Error('story_piece_missing')
    whole.set(piece, at)
    at += piece.length
  }
  const storageKey = `${prefix}/${part.id}.${part.type.split('/')[1]}`
  await store.put(storageKey, whole.subarray(0, at), part.type)
  const longest = part.pieces * STORY_PIECE_SECONDS + STORY_PIECE_SECONDS
  await db
    .update(storyParts)
    .set({
      storageKey,
      bytes: at,
      seconds: Math.min(Math.max(1, Math.round(input.seconds)), longest),
      heard: input.heard,
    })
    .where(eq(storyParts.id, part.id))
  await store.remove(keys)
  return 'closed'
}

export type GiveResult = 'given' | 'nothing' | 'not-finished' | 'not-open'

/** The family can hear it from now on. Until this, nobody can. */
export async function giveAnswer(
  db: ExtensionDb,
  answer: StoryAnswerRow,
  now: Date,
): Promise<GiveResult> {
  if (answer.state === 'given') return 'given'
  if (answer.state !== 'open') return 'not-open'
  let seconds = 0
  if (answer.kind === 'voice') {
    const parts = await partsOf(db, answer.id)
    if (parts.some((part) => !part.storageKey)) return 'not-finished'
    if (parts.length === 0) return 'nothing'
    seconds = parts.reduce((all, part) => all + part.seconds, 0)
  }
  await db
    .update(storyAnswers)
    .set({ state: 'given', givenAt: now, seconds })
    .where(and(eq(storyAnswers.id, answer.id), eq(storyAnswers.state, 'open')))
  return 'given'
}

/**
 * Typed by the person themself, signed in: their words, needing nobody to check.
 * With the printed code it is most likely them, and only the family can tell:
 * so it is kept as they typed it, and printed once somebody says that it is.
 */
export async function giveTyped(
  db: ExtensionDb,
  answer: StoryAnswerRow,
  text: string,
  who: StoryWho,
  now: Date,
): Promise<void> {
  const own = who.as === 'teller'
  await db.batch([
    db.insert(storyWords).values({
      answerId: answer.id,
      familyId: answer.familyId,
      version: 1,
      sentences: paragraphs(text).map((line) => ({
        text: line,
        at: null,
        para: true as const,
        ...(own ? { hers: true as const } : {}),
      })),
      source: 'person',
      byUser: who.as === 'device' ? null : who.userId,
      byTeller: who.as !== 'member',
      checkedAt: who.as === 'device' ? null : now,
      checkedBy: who.as === 'device' ? null : who.userId,
      createdAt: now,
    }),
    db
      .update(storyAnswers)
      .set({ state: 'given', givenAt: now })
      .where(eq(storyAnswers.id, answer.id)),
  ])
}

/** The photograph of a page they wrote. It is given as it is: there is nothing to finish. */
export async function addPage(
  db: ExtensionDb,
  store: StoryStore,
  answer: StoryAnswerRow,
  page: { bytes: Uint8Array; width: number; height: number },
  now: Date,
): Promise<void> {
  const pageKey = `${answerPrefix(answer)}/page.jpg`
  await store.put(pageKey, page.bytes, 'image/jpeg')
  await db
    .update(storyAnswers)
    .set({
      pageKey,
      pageWidth: page.width,
      pageHeight: page.height,
      state: 'given',
      givenAt: now,
    })
    .where(eq(storyAnswers.id, answer.id))
}

/** Every line that has something on it, as it was typed. */
export const paragraphs = (text: string): string[] =>
  text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)

/**
 * Gone for good: the files first. By where they are kept and not by what the
 * rows name, since a write that failed half way leaves a file no row does.
 */
export async function deleteAnswer(
  db: ExtensionDb,
  store: StoryStore,
  answer: StoryAnswerRow,
): Promise<void> {
  await store.removeUnder(`${answerPrefix(answer)}/`)
  await db.batch([
    db.delete(storyParts).where(eq(storyParts.answerId, answer.id)),
    db.delete(storyWords).where(eq(storyWords.answerId, answer.id)),
    db.delete(storyAnswers).where(eq(storyAnswers.id, answer.id)),
  ])
}

/**
 * Takes an answer away from everyone at once. One nobody has heard yet is
 * deleted; one the family has can be put back for thirty days. Any member may,
 * because every recording begins by telling the person that any of them can.
 */
export async function takeAway(
  db: ExtensionDb,
  store: StoryStore,
  answer: StoryAnswerRow,
  who: StoryWho,
  now: Date,
): Promise<'away' | 'not-theirs'> {
  const theirs = await isTheirs(answer, who, now)
  if (answer.state === 'open') {
    if (!theirs) return 'not-theirs'
    await deleteAnswer(db, store, answer)
    return 'away'
  }
  if (who.as === 'device' && !theirs) return 'not-theirs'
  await db
    .update(storyAnswers)
    .set({
      state: 'away',
      awayAt: now,
      awayBy: who.as === 'device' ? null : who.userId,
      awayByTeller: who.as !== 'member',
    })
    .where(
      and(
        eq(storyAnswers.id, answer.id),
        // The person taking back what a member had taken away already: then the
        // family can no longer put it back.
        or(
          eq(storyAnswers.state, 'given'),
          who.as === 'member' ? undefined : eq(storyAnswers.awayByTeller, false),
        ),
      ),
    )
  return 'away'
}

/** What the person took back, only they can put back. */
export async function putBack(
  db: ExtensionDb,
  answer: StoryAnswerRow,
  who: StoryWho,
  now: Date,
): Promise<'back' | 'not-theirs'> {
  if (answer.state === 'given') return 'back'
  if (answer.state !== 'away') return 'not-theirs'
  if (who.as === 'member' && answer.awayByTeller) return 'not-theirs'
  // A device shows only that somebody had the page: what the family took away stays away.
  if (who.as === 'device' && !(answer.awayByTeller && (await isTheirs(answer, who, now)))) {
    return 'not-theirs'
  }
  await db
    .update(storyAnswers)
    .set({ state: 'given', awayAt: null, awayBy: null, awayByTeller: false })
    .where(and(eq(storyAnswers.id, answer.id), eq(storyAnswers.state, 'away')))
  return 'back'
}

const PURGE_AT_ONCE = 50

/** The daily sweep: what was never given, and what was taken back and left. */
export async function purgeAnswers(
  db: ExtensionDb,
  store: StoryStore,
  now: Date,
): Promise<{ count: number; truncated: boolean }> {
  const old = await db
    .select()
    .from(storyAnswers)
    .where(
      or(
        and(
          eq(storyAnswers.state, 'open'),
          lt(storyAnswers.createdAt, new Date(now.getTime() - STORY_OPEN_DAYS * DAY)),
        ),
        and(
          eq(storyAnswers.state, 'away'),
          lt(storyAnswers.awayAt, new Date(now.getTime() - STORY_AWAY_DAYS * DAY)),
        ),
      ),
    )
    .limit(PURGE_AT_ONCE)
  for (const answer of old) await deleteAnswer(db, store, answer)
  return { count: old.length, truncated: old.length === PURGE_AT_ONCE }
}

/** What this device or person began and has not given yet: "You were telling us something." */
export async function unfinished(
  db: ExtensionDb,
  bookId: string,
  who: StoryWho,
  now: Date,
): Promise<StoryAnswerRow[]> {
  const rows = await db
    .select()
    .from(storyAnswers)
    .where(
      and(
        eq(storyAnswers.bookId, bookId),
        eq(storyAnswers.state, 'open'),
        eq(storyAnswers.kind, 'voice'),
        who.as === 'device' ? undefined : isNull(storyAnswers.deviceKey),
      ),
    )
    .orderBy(asc(storyAnswers.createdAt))
  const mine: StoryAnswerRow[] = []
  for (const row of rows) if (await isTheirs(row, who, now)) mine.push(row)
  return mine
}

/** What a device has given or taken back, in any book, while it may still change that. */
export async function toldOnDevice(
  db: ExtensionDb,
  key: string,
  now: Date,
): Promise<{ answer: StoryAnswerRow; book: StoryBookRow }[]> {
  const since = new Date(now.getTime() - STORY_DEVICE_DAYS * DAY)
  return db
    .select({ answer: storyAnswers, book: storyBooks })
    .from(storyAnswers)
    .innerJoin(storyBooks, eq(storyBooks.id, storyAnswers.bookId))
    .where(
      and(
        eq(storyAnswers.deviceKey, await deviceMark(key)),
        inArray(storyAnswers.state, ['given', 'away']),
        or(gte(storyAnswers.createdAt, since), gte(storyAnswers.awayAt, since)),
      ),
    )
    .orderBy(asc(storyAnswers.createdAt))
}

/** What somebody told as themself, in every family, whether or not they are still in it. */
export const toldByMe = (
  db: ExtensionDb,
  userId: string,
): Promise<{ answer: StoryAnswerRow; book: StoryBookRow }[]> =>
  db
    .select({ answer: storyAnswers, book: storyBooks })
    .from(storyAnswers)
    .innerJoin(storyBooks, eq(storyBooks.id, storyAnswers.bookId))
    .where(and(eq(storyBooks.tellerId, userId), inArray(storyAnswers.state, ['given', 'away'])))
    .orderBy(asc(storyAnswers.toldOn), asc(storyAnswers.createdAt))
