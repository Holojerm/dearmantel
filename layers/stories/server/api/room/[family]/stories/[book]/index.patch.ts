// PATCH /api/room/<family>/stories/<book> — what they are called and what not
// to ask about, by whoever looks after the questions. Anyone in the family may
// say "Ask no more questions", and need not say why; asking again is for
// whoever looks after them.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { STORY_NAME_MAX, storyCareSchema } from '../../../../../../shared/utils/story-types'
import { requireBook, requireCaretaker } from '../../../../../utils/story-access'
import { findBook, setAsking, setBook } from '../../../../../utils/story-books'
import { fillQueue } from '../../../../../utils/story-queue'

const bodySchema = z.union([
  z.object({ asking: z.boolean() }).strict(),
  z
    .object({
      name: z.string().trim().min(1).max(STORY_NAME_MAX).optional(),
      care: storyCareSchema.optional(),
    })
    .strict(),
])

export default defineEventHandler(async (event) => {
  const body = await readValidatedBody(event, bodySchema.parse)
  if ('asking' in body && !body.asking) {
    const { book } = await requireBook(event)
    await setAsking(db, book.id, false)
    return { ok: true }
  }
  const { family, book } = await requireCaretaker(event)
  if (family.closed) throw createError({ statusCode: 409, message: 'This family is closed.' })
  if ('asking' in body) {
    await setAsking(db, book.id, true)
    return { ok: true }
  }
  if (body.name || body.care) {
    await setBook(db, book.id, {
      ...(body.name ? { name: body.name } : {}),
      ...(body.care ? { care: body.care } : {}),
    })
  }
  if (body.care) await fillQueue(db, (await findBook(db, family.id, book.id))!)
  return { ok: true }
})
