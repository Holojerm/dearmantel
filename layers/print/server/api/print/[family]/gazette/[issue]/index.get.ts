// GET /api/print/<family>/gazette/<issue> — everything the posting page
// shows: the issue, this person's households and return address, and what
// they have already posted of it. Someone who may not post gets the issue
// and nothing else.

import { db } from '@nuxthub/db'

import { readRoomIssue } from '#layers/room/server/utils/room-issues'

import type { GazettePostView } from '../../../../../../shared/utils/print-types'
import {
  addressView,
  findReturnAddress,
  listHouseholds,
} from '../../../../../utils/print-addresses'
import { householdsPosted, listOrders, refreshOrders } from '../../../../../utils/print-orders'
import { printProvider, requirePrintRoom } from '../../../../../utils/print-runtime'

export default defineEventHandler(async (event): Promise<GazettePostView> => {
  const { user, family, limit } = await requirePrintRoom(event)
  const allowed = limit > 0
  const now = new Date()
  const issue = await readRoomIssue(db, family, getRouterParam(event, 'issue') ?? '', now)
  if (!issue || issue.kind !== 'gazette') {
    throw createError({ statusCode: 404, message: 'There is no gazette for that month.' })
  }
  const provider = printProvider()
  const mode = provider?.mode ?? 'off'
  if (!allowed) {
    return {
      issue,
      allowed,
      limit,
      posted: 0,
      mode,
      households: [],
      returnAddress: null,
      orders: [],
    }
  }
  if (provider) await refreshOrders(db, provider, user.id, family.id, issue.id, now)
  const returnAddress = await findReturnAddress(db, user.id)
  return {
    issue,
    allowed,
    limit,
    posted: await householdsPosted(db, family.id, issue.id),
    mode,
    households: await listHouseholds(db, user.id, family.id),
    returnAddress: returnAddress ? addressView(returnAddress) : null,
    orders: await listOrders(db, user.id, family.id, issue.id),
  }
})
