// GET /api/print/rooms — the rooms this person may post a gazette from, and
// the two months that may go. The page that posts for every room starts here.

import { db } from '@nuxthub/db'

import { postableGazetteIds } from '../../../shared/utils/gazette-postable'
import type { PostRoomsView } from '../../../shared/utils/print-types'
import { parseAllowList } from '../../utils/print-entitlement'
import { postableRooms } from '../../utils/print-rooms'

export default defineEventHandler(async (event): Promise<PostRoomsView> => {
  const { user } = await requireUserSession(event)
  return {
    rooms: await postableRooms(db, user, parseAllowList(useRuntimeConfig().print.allowEmails)),
    postable: postableGazetteIds(new Date()),
  }
})
