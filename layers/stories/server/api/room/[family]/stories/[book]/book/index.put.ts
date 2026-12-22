// PUT /api/room/<family>/stories/<book>/book — what goes in the printed book:
// its title, a dedication, which answers, their order, and photographs from the
// room. Not the words, which are put right on the answer, against the recording.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import {
  STORY_DEDICATION_MAX,
  STORY_TITLE_MAX,
  storyBookPlanSchema,
} from '../../../../../../../shared/utils/story-types'
import { requireBook } from '../../../../../../utils/story-access'
import { setBook } from '../../../../../../utils/story-books'

const bodySchema = z.object({
  title: z.string().trim().max(STORY_TITLE_MAX),
  dedication: z.string().trim().max(STORY_DEDICATION_MAX),
  plan: storyBookPlanSchema,
})

export default defineEventHandler(async (event) => {
  const { family, book } = await requireBook(event)
  const body = await readValidatedBody(event, bodySchema.parse)
  if (family.closed) throw createError({ statusCode: 409, message: 'This family is closed.' })
  await setBook(db, book.id, body)
  return { ok: true }
})
