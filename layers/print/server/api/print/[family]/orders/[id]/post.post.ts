// POST /api/print/<family>/orders/<id>/post — hands the proof to the printer.
// This is the step that puts paper in the post.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { findOrder, postProof } from '../../../../../utils/print-orders'
import { postRecipients } from '../../../../../utils/print-recipients'
import { printStore, requirePoster, requirePrintRoom } from '../../../../../utils/print-runtime'

const REFUSALS = {
  gone: [404, 'That proof is gone. Make it again.'],
  'too-old': [409, "Only this month's gazette and last month's can be posted on paper."],
  'not-recipient': [409, 'The gazette is not posted to them any more.'],
  'no-address': [409, 'An address it needs has been removed. Add it again, then make the proof.'],
  refused: [409, 'We cannot post to that address.'],
  changed: [
    409,
    'The question at the end has changed since the proof was made. Make the proof again.',
  ],
  already: [409, 'This gazette has already been posted to that address.'],
  'in-hand': [409, 'It is already on its way to the printer.'],
  limit: [409, 'This gazette has gone to every household the family may post it to.'],
} as const

export default defineEventHandler(async (event) => {
  const id = z.string().uuid().safeParse(getRouterParam(event, 'id'))
  const room = await requirePrintRoom(event)
  const order = id.success ? await findOrder(db, room.user.id, room.family.id, id.data) : null
  const issueId = order?.issueId ?? ''
  // What may be posted goes by the month the proof is of.
  const { user, family, provider, limit, open } = await requirePoster(event, issueId)
  await rateLimit(event, {
    name: 'print-post',
    // Every household of two large rooms in one go; the family's own allowance still binds.
    limit: 30,
    windowSeconds: 3600,
    identifier: user.id,
  })
  const result = order
    ? await postProof(
        db,
        {
          provider,
          store: printStore,
          limit,
          recipients: (await postRecipients(db, family.id, issueId, open)).map((one) => one.id),
        },
        user.id,
        family.id,
        order.id,
        new Date(),
      )
    : ({ status: 'gone' } as const)
  if (result.status === 'posted') return { posted: true }
  if (result.status === 'failed') {
    throw createError({
      statusCode: 502,
      message: result.retry
        ? 'The printer could not be reached. Nothing was posted. Try again.'
        : 'The printer refused it. Nothing was posted. Make the proof again.',
    })
  }
  const [statusCode, message] = REFUSALS[result.status]
  throw createError({ statusCode, message })
})
