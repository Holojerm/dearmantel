// Who a gazette may be posted to. A household is a member of the family
// (owner, 2026-12-05): those someone pays the gazette by post for, or, for an
// admin or someone on the list (print-entitlement.ts), anyone in the family.
// The poster is told each one's name and the state their address is in, and
// never the address, unless it is their own.

import { roomMembers } from '#layers/room/server/utils/room-families'
import { runningGazetteRecipients } from '#layers/room/server/utils/room-gazette-post'
import type { ExtensionDb } from '#server/utils/extensions'

import type { PostRecipient } from '../../shared/utils/print-types'
import { addressStates } from './print-addresses'

export async function postRecipients(
  db: ExtensionDb,
  familyId: string,
  /** True for someone who may post without paying. */
  open: boolean,
): Promise<PostRecipient[]> {
  const members = await roomMembers(db, familyId)
  const paid = open ? null : new Set(await runningGazetteRecipients(db, familyId))
  const chosen = paid ? members.filter((member) => paid.has(member.id)) : members
  const states = await addressStates(
    db,
    chosen.map((member) => member.id),
  )
  return chosen.map((member) => ({
    id: member.id,
    name: member.name,
    addressState: states.get(member.id) ?? null,
  }))
}
