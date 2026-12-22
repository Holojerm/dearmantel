// POST /api/print/<family>/people/<person>/answer — a member's yes or no to
// "this is you". Only the member who was asked can answer.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { answerJoin } from '../../../../../utils/post-person-joins'
import { requirePrintRoom } from '../../../../../utils/print-runtime'

const bodySchema = z.object({ yes: z.boolean() })

export default defineEventHandler(async (event) => {
  const { user, family } = await requirePrintRoom(event)
  const { yes } = await readValidatedBody(event, bodySchema.parse)
  const id = getRouterParam(event, 'person') ?? ''
  const result = await answerJoin(db, family.id, user.id, id, yes, new Date())
  if (result === 'gone') {
    throw createError({ statusCode: 404, message: 'Nobody is asking that any more.' })
  }
  if (result === 'has-gazette') {
    throw createError({
      statusCode: 409,
      message: 'You get the gazette already. Ask whoever pays to cancel one of the two.',
    })
  }
  return { joined: result === 'joined' }
})
