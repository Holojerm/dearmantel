// POST /api/tell/open — the printed code, typed or from the square one, and the
// month whose page it was on. Answers with who the page is from and the question
// on it, and with what this device has told before. It names no one but the
// person and the family, and reads none of the family's answers.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import type { TellView } from '../../../shared/utils/story-types'
import { ensureTellKey, requireOpen, tellFamily } from '../../utils/story-access'
import { toldOnDevice, unfinished } from '../../utils/story-answers'
import { storyTranscriber } from '../../utils/story-runtime'
import { questionsPrinted } from '../../utils/story-queue'
import { bookOfCode, tellQuestions, toldViews } from '../../utils/story-tell'

const bodySchema = z.object({
  code: z.string().max(40),
  issue: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .nullable(),
})

export default defineEventHandler(async (event): Promise<TellView> => {
  requireOpen(event)
  await rateLimit(event, { name: 'tell-open', limit: 30, windowSeconds: 600 })
  const { code: typed, issue } = await readValidatedBody(event, bodySchema.parse)
  const book = await bookOfCode(typed)
  if (!book) {
    throw createError({
      statusCode: 404,
      message: 'We do not know that code. Look at the page again, letter by letter.',
    })
  }
  const family = await tellFamily(book.familyId)
  if (!family || family.closed) {
    throw createError({ statusCode: 410, message: 'This family is not collecting answers now.' })
  }
  const who = { as: 'device', key: ensureTellKey(event) } as const
  const now = new Date()
  const told = await toldOnDevice(db, who.key, now)
  setHeader(event, 'Cache-Control', 'private, no-store')
  return {
    name: book.name,
    family: family.name,
    questions: await tellQuestions(db, book, await questionsPrinted(db, book.id, issue)),
    unfinished: await toldViews(db, await unfinished(db, book.id, who, now)),
    // Only for this person: a tablet in a care home is used by more than one.
    told: await toldViews(
      db,
      told.filter((one) => one.book.id === book.id).map((one) => one.answer),
    ),
    machine: storyTranscriber(event) !== null,
  }
})
