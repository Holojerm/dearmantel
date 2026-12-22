// GET /api/print/<family>/orders/<id>/proof — the proof PDF, to whoever made
// it. These are the bytes the printer will get.

import { blob } from '@nuxthub/blob'
import { db } from '@nuxthub/db'
import { z } from 'zod'

import { findOrder } from '../../../../../utils/print-orders'
import { requirePrintRoom } from '../../../../../utils/print-runtime'

// Their own, so nothing else is asked: whether it may be posted is asked when it is.
export default defineEventHandler(async (event) => {
  const { user, family } = await requirePrintRoom(event)
  const id = z.string().uuid().safeParse(getRouterParam(event, 'id'))
  const order = id.success ? await findOrder(db, user.id, family.id, id.data) : null
  if (!order?.proofKey || order.status !== 'proof') {
    throw createError({ statusCode: 404, message: 'That proof is gone. Make it again.' })
  }
  setHeader(event, 'Cache-Control', 'private, no-store')
  setHeader(event, 'Content-Disposition', 'inline; filename="gazette-proof.pdf"')
  return blob.serve(event, order.proofKey)
})
