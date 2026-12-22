// POST /api/tell/decline — "Not this one", and taking that back. Whoever holds
// the page can say it, so the family can undo it too.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { setDeclined } from '../../utils/story-queue'
import { codeSchema, requireTellCode } from '../../utils/story-tell'

const bodySchema = z.object({
  ...codeSchema,
  questionId: z.string().uuid(),
  declined: z.boolean(),
})

export default defineEventHandler(async (event) => {
  const { code, questionId, declined } = await readValidatedBody(event, bodySchema.parse)
  const { book } = await requireTellCode(event, code)
  if (!(await setDeclined(db, book.id, questionId, declined, new Date(), true))) {
    throw createError({ statusCode: 404, message: 'That question is not there any more.' })
  }
  return { ok: true }
})
