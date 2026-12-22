// GET /api/print/<family>/may-post?issue=<id> — whether this person may post
// a gazette and which one, so a page can offer it only where it can be done.

import { db } from '@nuxthub/db'

import { postableGazetteIds } from '../../../../shared/utils/gazette-postable'
import type { MayPostView } from '../../../../shared/utils/print-types'
import { listOrders } from '../../../utils/print-orders'
import { requirePrintRoom } from '../../../utils/print-runtime'

export default defineEventHandler(async (event): Promise<MayPostView> => {
  const issue = String(getQuery(event).issue ?? '')
  const { user, family, limit } = await requirePrintRoom(event, issue)
  const allowed = limit > 0
  return {
    allowed,
    postable: postableGazetteIds(new Date()),
    posted: allowed && issue ? (await listOrders(db, user.id, family.id, issue)).length : 0,
  }
})
