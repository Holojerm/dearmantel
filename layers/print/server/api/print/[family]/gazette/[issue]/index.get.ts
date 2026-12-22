// GET /api/print/<family>/gazette/<issue> — everything the posting page
// shows: the issue (this month's as it stands, or a finished one), who it may
// be posted to, by name and state, this person's own address, and what they
// have already posted of it. Someone who may not post gets the issue and
// nothing else. No member's address is in it but the poster's own, and, for
// someone who posts without paying, those they typed that the member has not
// saved themself.

import { db } from '@nuxthub/db'

import { gazetteNames } from '#layers/room/server/utils/room-gazette-takeover-deps'
import { readRoomGazetteSoFar } from '#layers/room/server/utils/room-issues'

import { postableGazetteIds } from '../../../../../../shared/utils/gazette-postable'
import type { GazettePostView } from '../../../../../../shared/utils/print-types'
import { addressView, findAddress } from '../../../../../utils/print-addresses'
import {
  householdsPosted,
  listOrders,
  recipientsPosted,
  refreshOrders,
} from '../../../../../utils/print-orders'
import { postRecipients } from '../../../../../utils/print-recipients'
import { printProvider, requirePrintRoom } from '../../../../../utils/print-runtime'

export default defineEventHandler(async (event): Promise<GazettePostView> => {
  const issueId = getRouterParam(event, 'issue') ?? ''
  const { user, family, limit, open } = await requirePrintRoom(event, issueId)
  const allowed = limit > 0
  const now = new Date()
  const issue = await readRoomGazetteSoFar(db, family, issueId, now)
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
      postedTo: [],
      mode,
      recipients: [],
      myAddress: null,
      orders: [],
    }
  }
  if (provider) await refreshOrders(db, provider, user.id, family.id, issue.id, now)
  const mine = await findAddress(db, user.id)
  const names = await gazetteNames(db, family.id, user.id)
  return {
    issue,
    allowed,
    postable,
    limit,
    posted: await householdsPosted(db, family.id, issue.id),
    postedTo: await recipientsPosted(db, family.id, issue.id),
    mode,
    recipients: await postRecipients(db, family.id, issue.id, open, user.id),
    myAddress: mine ? addressView(mine) : null,
    orders: await listOrders(db, user.id, family.id, issue.id, names),
  }
})
