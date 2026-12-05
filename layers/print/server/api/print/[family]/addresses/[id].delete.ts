// DELETE /api/print/<family>/addresses/<id> — forgets one of the person's
// own addresses, a household or their return address, at once.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { removeAddress } from '../../../../utils/print-addresses'
import { requirePrintRoom } from '../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  // No entitlement check: someone who may no longer post can still take
  // their addresses back.
  const { user } = await requirePrintRoom(event)
  const id = z.string().uuid().safeParse(getRouterParam(event, 'id'))
  if (!id.success || !(await removeAddress(db, user.id, id.data))) {
    throw createError({ statusCode: 404, message: 'That address is not one of yours.' })
  }
  return { removed: true }
})
