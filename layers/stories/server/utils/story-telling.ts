// The steps of telling something, the same for a member of the family and for a
// device at /tell. The routes say who is asking (story-access.ts); this turns a
// request into the rule it is about and the rule's refusal into words.

import { db } from '@nuxthub/db'
import type { H3Event } from 'nitro/h3'
import { z } from 'zod'

import {
  STORY_ANSWER_SECONDS_MAX,
  STORY_AUDIO_TYPES,
  STORY_CODE_ANSWERS_A_DAY,
  STORY_PARTS_MAX,
  STORY_PIECE_BYTES_MAX,
  STORY_PIECES_MAX,
  STORY_TYPED_MAX,
} from '../../shared/utils/story-types'
import type { StoryBookRow } from '../db/schema'
import type { StoryTelling } from './story-access'
import {
  addPiece,
  closePart,
  giveAnswer,
  giveTyped,
  partsOf,
  putBack,
  startAnswer,
  startPart,
  takeAway,
  type StoryWho,
} from './story-answers'
import { dropEditions } from './story-editions'
import { serveStoryFile, storyStore } from './story-runtime'

const DAY = 24 * 60 * 60 * 1000

const sinceDay = (day: string) => Date.now() - Date.parse(`${day}T12:00:00Z`)
/** Not after today, wherever they are: a day ahead of ours is as far as that can be. */
export const toldOnSchema = z
  .string()
  .regex(/^(19|20)\d{2}-\d{2}-\d{2}$/)
  .refine((day) => sinceDay(day) > -1.6 * DAY)
/** What is being said now is told today. */
const todaySchema = toldOnSchema.refine((day) => sinceDay(day) < 1.6 * DAY)

export const startTellingSchema = z.object({
  questionId: z.string().uuid().nullable(),
  toldOn: todaySchema,
  /** "Yes, record me": pressed by the person, after reading or hearing who will hear it. */
  agreed: z.literal(true),
})
export const typedTellingSchema = z.object({
  questionId: z.string().uuid().nullable(),
  toldOn: toldOnSchema,
  text: z.string().trim().min(1).max(STORY_TYPED_MAX),
})

const refuse = (statusCode: number, message: string) => createError({ statusCode, message })
const NOT_OPEN = () => refuse(409, 'That was given to the family, or is not here any more.')

async function started(
  book: StoryBookRow,
  who: StoryWho,
  input: { questionId: string | null; toldOn: string; kind: 'voice' | 'typed' },
) {
  const result = await startAnswer(db, book, who, input, new Date())
  if (result.status === 'started') return result.answer
  throw result.status === 'no-question'
    ? refuse(404, 'That question is not there any more.')
    : refuse(429, 'That is all we can keep for today. Go on tomorrow.')
}

/** One begun and thrown away leaves no row to count, so each is counted as it begins. */
async function countStart(event: H3Event, book: StoryBookRow, who: StoryWho) {
  if (who.as !== 'device') return
  await rateLimit(event, {
    name: 'tell-begin',
    limit: STORY_CODE_ANSWERS_A_DAY * 2,
    windowSeconds: 24 * 60 * 60,
    identifier: book.id,
  })
}

export async function startTelling(
  event: H3Event,
  book: StoryBookRow,
  who: StoryWho,
  { questionId, toldOn }: z.infer<typeof startTellingSchema>,
) {
  await countStart(event, book, who)
  const answer = await started(book, who, { questionId, toldOn, kind: 'voice' })
  setResponseStatus(event, 201)
  return { id: answer.id }
}

export async function giveWriting(
  event: H3Event,
  book: StoryBookRow,
  who: StoryWho,
  { questionId, toldOn, text }: z.infer<typeof typedTellingSchema>,
) {
  await countStart(event, book, who)
  const answer = await started(book, who, { questionId, toldOn, kind: 'typed' })
  await giveTyped(db, answer, text, who, new Date())
  setResponseStatus(event, 201)
  return { id: answer.id }
}

const partSchema = z.object({
  position: z.number().int().min(0).max(STORY_PARTS_MAX),
  type: z.enum(STORY_AUDIO_TYPES),
})
export async function beginPart(event: H3Event, { answer }: StoryTelling) {
  const result = await startPart(db, answer, await readValidatedBody(event, partSchema.parse))
  if (result.status !== 'ready') {
    throw result.status === 'not-open'
      ? NOT_OPEN()
      : refuse(413, 'That is as long as one answer can be.')
  }
  // How much of it is here already, for a phone that lost its place.
  return { id: result.part.id, next: result.part.pieces, closed: !!result.part.storageKey }
}

const partIdSchema = z.string().uuid()
const partId = (event: H3Event) => {
  const parsed = partIdSchema.safeParse(getRouterParam(event, 'part'))
  if (!parsed.success) throw NOT_OPEN()
  return parsed.data
}
const indexSchema = z.object({ index: z.coerce.number().int().min(0).max(STORY_PIECES_MAX) })

export async function keepPiece(event: H3Event, { answer }: StoryTelling) {
  // A piece arrives every five seconds, and what piled up while the line was
  // down comes at once.
  await rateLimit(event, {
    name: 'story-piece',
    limit: 700,
    windowSeconds: 600,
    identifier: answer.id,
  })
  const { index } = await getValidatedQuery(event, indexSchema.parse)
  if (Number(getHeader(event, 'content-length') ?? 0) > STORY_PIECE_BYTES_MAX) {
    throw refuse(413, 'That piece is too large.')
  }
  const bytes = new Uint8Array(await event.req.arrayBuffer())
  if (!bytes.length || bytes.length > STORY_PIECE_BYTES_MAX) {
    throw refuse(413, 'That piece is too large.')
  }
  const result = await addPiece(db, storyStore, answer, partId(event), index, bytes)
  if (result.status === 'not-open') throw NOT_OPEN()
  if (result.status === 'too-much') throw refuse(413, 'That is as long as one answer can be.')
  return { next: result.status === 'wait' ? result.next : index + 1 }
}

const closeSchema = z.object({
  seconds: z
    .number()
    .min(0)
    .max(STORY_ANSWER_SECONDS_MAX + 60),
  heard: z.boolean(),
})
export async function endPart(event: H3Event, { answer }: StoryTelling) {
  const input = await readValidatedBody(event, closeSchema.parse)
  const result = await closePart(db, storyStore, answer, partId(event), input)
  if (result === 'not-open') throw NOT_OPEN()
  // One with no sound in it is gone, and must not be offered to be heard.
  return { kept: result === 'closed' }
}

export async function giveToFamily({ answer }: StoryTelling) {
  const result = await giveAnswer(db, answer, new Date())
  if (result === 'nothing') throw refuse(409, 'Nothing has been recorded yet.')
  if (result === 'not-finished') throw refuse(409, 'Some of it is still being sent. Try again.')
  if (result === 'not-open') throw NOT_OPEN()
  return { given: true }
}

export async function takeItAway({ answer, book, who }: StoryTelling) {
  const result = await takeAway(db, storyStore, answer, who, new Date())
  if (result !== 'away') throw refuse(403, 'Only whoever told it can take this away.')
  // No book made with it is left either.
  if (answer.state !== 'open') await dropEditions(db, storyStore, book)
  return { away: true }
}

export async function putItBack({ answer, who }: StoryTelling) {
  if ((await putBack(db, answer, who, new Date())) !== 'back') {
    throw refuse(403, 'Only whoever took it back can give it again.')
  }
  return { back: true }
}

export async function playPart(event: H3Event, { answer }: StoryTelling) {
  if (answer.state === 'away') throw refuse(404, 'That is not here any more.')
  // A browser asks for one recording in many small parts.
  await rateLimit(event, { name: 'story-play', limit: 900, windowSeconds: 600 })
  const id = partId(event)
  const part = (await partsOf(db, answer.id)).find((row) => row.id === id)
  if (!part?.storageKey) throw refuse(404, 'That is not here any more.')
  return serveStoryFile(event, part.storageKey, part.type)
}
