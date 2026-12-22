// POST /api/print/<family>/people — someone to give the gazette to who has no
// account. A name, and nothing else about them.

import { db } from '@nuxthub/db'

import { addPostPerson, POST_PEOPLE_MAX } from '#layers/room/server/utils/room-post-people'

import { postPersonSchema } from '../../../../../shared/utils/gift-types'
import { requirePrintRoom } from '../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { user, family } = await requirePrintRoom(event)
  if (family.closed) throw createError({ statusCode: 409, message: 'This family is closed.' })
  await rateLimit(event, {
    name: 'post-person',
    limit: 20,
    windowSeconds: 3600,
    identifier: user.id,
  })
  const { name } = await readValidatedBody(event, postPersonSchema.parse)
  const result = await addPostPerson(db, { familyId: family.id, addedBy: user.id, name })
  if (result.status === 'too-many') {
    throw createError({
      statusCode: 409,
      message: `You have added ${POST_PEOPLE_MAX} people here already. Remove one first.`,
    })
  }
  setResponseStatus(event, 201)
  return { id: result.id }
})
