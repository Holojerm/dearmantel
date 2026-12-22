// POST /api/print/<family>/people/<person>/joined — which member someone who
// only got post has become, said by whoever added them or pays. It asks that
// member; nothing moves until they say yes (answer.post.ts).

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { sayJoined } from '../../../../../utils/post-person-joins'
import { requirePrintRoom } from '../../../../../utils/print-runtime'

const bodySchema = z.object({ member: z.string().min(1).max(128).nullable() })

const REFUSALS = {
  gone: [404, 'That is not someone you added.'],
  'not-member': [400, 'Choose someone in this family.'],
  'not-you': [400, 'Somebody else has to say that they have become you.'],
  'has-gazette': [409, 'They get the gazette already. Cancel one of the two.'],
} as const

export default defineEventHandler(async (event) => {
  const { user, family } = await requirePrintRoom(event)
  const { member } = await readValidatedBody(event, bodySchema.parse)
  const id = getRouterParam(event, 'person') ?? ''
  const result = await sayJoined(db, family.id, user.id, id, member)
  if (result !== 'asked') {
    const [statusCode, message] = REFUSALS[result]
    throw createError({ statusCode, message })
  }
  return { asked: member !== null }
})
