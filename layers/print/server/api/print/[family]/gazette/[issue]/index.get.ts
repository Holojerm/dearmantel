// GET /api/print/<family>/gazette/<issue> — everything the posting page
// shows: the issue (this month's as it stands, or a finished one), this person's households and return address, and what
// they have already posted of it. Someone who may not post gets the issue
// and nothing else.

import { db } from '@nuxthub/db'

import { readRoomGazetteSoFar } from '#layers/room/server/utils/room-issues'

import { postableGazetteIds } from '../../../../../../shared/utils/gazette-postable'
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
  const issue = await readRoomGazetteSoFar(db, family, getRouterParam(event, 'issue') ?? '', now)
  if (!issue) {
    throw createError({ statusCode: 404, message: 'There is no gazette for that month.' })
  }
  const provider = printProvider()
  const mode = provider?.mode ?? 'off'
  const postable = postableGazetteIds(now)
  if (!allowed) {
    return {
      issue,
      allowed,
      postable,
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
    postable,
    limit,
    posted: await householdsPosted(db, family.id, issue.id),
    mode,
    households: await listHouseholds(db, user.id, family.id),
    returnAddress: returnAddress ? addressView(returnAddress) : null,
    orders: await listOrders(db, user.id, family.id, issue.id),
  }
})
