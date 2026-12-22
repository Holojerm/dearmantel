// POST /api/print/<family>/orders/<id>/stop — takes a gazette back before
// the printer starts on it.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { stopOrder } from '../../../../../utils/print-orders'
import { requirePrinter, requirePrintRoom } from '../../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  // Their own copy can be stopped whether or not anything is still paid for.
  const { user, family } = await requirePrintRoom(event)
  const provider = requirePrinter()
  const id = z.string().uuid().safeParse(getRouterParam(event, 'id'))
  const result = id.success
    ? await stopOrder(db, provider, user.id, family.id, id.data, new Date())
    : 'gone'
  if (result === 'gone') {
    throw createError({ statusCode: 404, message: 'That gazette is not with the printer.' })
  }
  if (result === 'too-late') {
    throw createError({
      statusCode: 409,
      message: 'It is too late to stop it. It is being printed.',
    })
  }
  return { stopped: true }
})
