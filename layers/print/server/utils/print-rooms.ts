// The family rooms a person may post a gazette from, for the page that posts
// a month for all of them. It names rooms and nothing else: each room's
// gazette, addresses and orders are still asked for room by room, through
// the same routes and the same checks as the room's own page.

import { roomFamiliesOf } from '#layers/room/server/utils/room-families'
import type { ExtensionDb } from '#server/utils/extensions'

import type { PostRoom } from '../../shared/utils/print-types'
import { gazetteHouseholdsAllowed } from './print-entitlement'

export async function postableRooms(
  db: ExtensionDb,
  user: { id: string; email?: string | null },
  allowEmails: string[],
): Promise<PostRoom[]> {
  const rooms: PostRoom[] = []
  for (const family of await roomFamiliesOf(db, user.id)) {
    if ((await gazetteHouseholdsAllowed(db, user, family.id, allowEmails)) > 0) {
      rooms.push({ id: family.id, name: family.name })
    }
  }
  return rooms
}
