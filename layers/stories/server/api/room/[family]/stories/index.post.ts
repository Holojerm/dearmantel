// POST /api/room/<family>/stories — start keeping someone's stories. Whoever
// starts says that the person was asked and agreed, and looks after it from then.

import { db } from '@nuxthub/db'

import { storyStartSchema } from '../../../../../shared/utils/story-types'
import { requireStoryRoom } from '../../../../utils/story-access'
import { findBook, startBook } from '../../../../utils/story-books'
import { fillQueue } from '../../../../utils/story-queue'

export default defineEventHandler(async (event) => {
  const { user, family } = await requireStoryRoom(event)
  const input = await readValidatedBody(event, storyStartSchema.parse)
  if (family.closed) throw createError({ statusCode: 409, message: 'This family is closed.' })
  const result = await startBook(db, family.id, user.id, input)
  if (result.status !== 'started') {
    throw result.status === 'has-one'
      ? createError({ statusCode: 409, message: 'This family is keeping their stories already.' })
      : createError({ statusCode: 400, message: 'Choose someone in this family.' })
  }
  await fillQueue(db, (await findBook(db, family.id, result.id))!)
  setResponseStatus(event, 201)
  return { id: result.id }
})
