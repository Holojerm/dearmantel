// PATCH /api/room/<family>/stories/<book>/questions/<question> — anyone in the
// family may put another question in the place of one still to come, move it to
// next, or, at the person's word, say "not this one" and take that back.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { storyQuestionSchema } from '../../../../../../../../shared/utils/story-types'
import { requireBook } from '../../../../../../../utils/story-access'
import { askNext, setDeclined, swapQuestion } from '../../../../../../../utils/story-queue'

const bodySchema = z.union([
  z.object({ next: z.literal(true) }).strict(),
  z.object({ declined: z.boolean() }).strict(),
  z.object({ instead: storyQuestionSchema }).strict(),
])
const REFUSALS = {
  printed: [409, 'That one has been printed, so it stays as it is.'],
  'not-for-them': [400, 'That question is not one of the choices.'],
  already: [409, 'That question is in the list already.'],
} as const

export default defineEventHandler(async (event) => {
  const { user, family, book } = await requireBook(event)
  const body = await readValidatedBody(event, bodySchema.parse)
  if (family.closed) throw createError({ statusCode: 409, message: 'This family is closed.' })
  const id = getRouterParam(event, 'question') ?? ''
  if ('declined' in body) {
    if (!(await setDeclined(db, book.id, id, body.declined, new Date()))) {
      throw createError({ statusCode: 404, message: 'That question is not there any more.' })
    }
    return { ok: true }
  }
  const result =
    'next' in body
      ? await askNext(db, book, id)
      : await swapQuestion(db, book, id, user.id, body.instead)
  if (result !== 'done') {
    const [statusCode, message] = REFUSALS[result]
    throw createError({ statusCode, message })
  }
  return { ok: true }
})
