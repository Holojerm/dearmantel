// What the page at /tell may be told: the question on the printed page, and
// what was told on this very device.

import { db } from '@nuxthub/db'
import type { H3Event } from 'nitro/h3'
import { z } from 'zod'

import { roomMembers } from '#layers/room/server/utils/room-families'
import type { ExtensionDb } from '#server/utils/extensions'
import { recordUnauthenticatedOpsEvent } from '#server/utils/ops'
import { checkRateLimit, d1RateLimitStore } from '#server/utils/rate-limit'

import { readStoryCode } from '../../shared/utils/story-code'
import type { TellQuestion, ToldView } from '../../shared/utils/story-types'
import type { StoryAnswerRow, StoryBookRow, StoryQuestionRow } from '../db/schema'
import { ensureTellKey, requireOpen, tellFamily } from './story-access'
import { partsOf } from './story-answers'
import { bookByCode } from './story-books'

/** In a day, from everywhere. Codes are not to be guessed; this says that someone is trying. */
const WRONG_A_DAY = 500

export const codeSchema = { code: z.string().max(40) }

/** The book a code belongs to. Every wrong one is counted, whichever route it was tried at. */
export async function bookOfCode(typed: string): Promise<StoryBookRow | null> {
  const code = readStoryCode(typed)
  const book = code ? await bookByCode(db, code) : null
  if (book) return book
  const wrong = await checkRateLimit(
    { store: d1RateLimitStore(db) },
    { key: 'tell-wrong', limit: WRONG_A_DAY, windowSeconds: 24 * 60 * 60 },
  )
  if (!wrong.allowed) {
    await recordUnauthenticatedOpsEvent(db, {
      kind: 'story_codes_tried',
      detail: `more than ${WRONG_A_DAY} wrong codes today`,
    })
  }
  return null
}

/** Someone with the page in their hand. The code is asked again for everything it opens. */
export async function requireTellCode(event: H3Event, typed: string) {
  requireOpen(event)
  await rateLimit(event, { name: 'tell-code', limit: 60, windowSeconds: 600 })
  const book = await bookOfCode(typed)
  const family = book && (await tellFamily(book.familyId))
  if (!book || !family || family.closed) {
    throw createError({ statusCode: 404, message: 'That code does not work any more.' })
  }
  return { book, who: { as: 'device', key: ensureTellKey(event) } as const }
}

export async function tellQuestions(
  db: ExtensionDb,
  book: StoryBookRow,
  rows: StoryQuestionRow[],
): Promise<TellQuestion[]> {
  const names = new Map(
    (await roomMembers(db, book.familyId)).map((member) => [member.id, member.name]),
  )
  return rows.map((row) => ({
    id: row.id,
    text: row.text,
    help: row.help,
    askedBy: (row.askedBy && names.get(row.askedBy)) || null,
    declined: row.declinedAt !== null,
  }))
}

export async function toldViews(db: ExtensionDb, rows: StoryAnswerRow[]): Promise<ToldView[]> {
  const views: ToldView[] = []
  for (const row of rows) {
    const parts = await partsOf(db, row.id)
    views.push({
      id: row.id,
      question: row.question,
      kind: row.kind,
      state: row.state,
      toldOn: row.toldOn,
      parts: parts.map((part) => ({
        id: part.id,
        position: part.position,
        seconds: part.seconds,
        next: part.pieces,
        closed: part.storageKey !== null,
      })),
    })
  }
  return views
}
