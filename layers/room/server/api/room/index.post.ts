// POST /api/room — start a family from the rooms page. The caller is its
// organiser. Families belong to the letters layer, which does the starting;
// this shares People's rate limit so the two doors are one.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { startRoomFamily } from '../../utils/room-families'

const bodySchema = z.object({ name: z.string().max(80) })

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  await rateLimit(event, {
    name: 'families-create',
    limit: 10,
    windowSeconds: 3600,
    identifier: user.id,
  })
  const { name } = await readValidatedBody(event, bodySchema.parse)
  const result = await startRoomFamily(db, user.id, name)
  if (result.status === 'started') return { id: result.id, next: result.next }
  if (result.status === 'needs-name') {
    throw createError({ statusCode: 409, message: 'Choose your own name first.' })
  }
  if (result.status === 'bad-name') {
    throw createError({
      statusCode: 400,
      message: 'Use letters, spaces and simple punctuation for the family name.',
    })
  }
  throw createError({ statusCode: 503, message: 'Families cannot be started right now.' })
})
