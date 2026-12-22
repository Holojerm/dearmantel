// Who a gazette may be posted to. A household is a member of the family
// (owner, 2026-12-05), or someone who only gets post (room-post-people.ts):
// those someone pays the gazette by post for, or, for an
// admin or someone on the list (print-entitlement.ts), anyone in the family.
// The poster is told each one's name and the state their address is in, and
// never the address, unless it is their own, or, for someone on the list, one
// they typed that its member has not saved themself.

import { runningGazetteRecipients } from '#layers/room/server/utils/room-gazette-post'
import { gazettePeople } from '#layers/room/server/utils/room-post-people'
import type { ExtensionDb } from '#server/utils/extensions'

import type { PostRecipient } from '../../shared/utils/print-types'
import { addressesTypedBy, addressStates } from './print-addresses'

export async function postRecipients(
  db: ExtensionDb,
  familyId: string,
  issueId: string,
  /** True for someone who may post without paying. */
  open: boolean,
  /** Who is posting, to offer them typing the addresses they may (`open` only). */
  posterId?: string,
): Promise<PostRecipient[]> {
  const members = await gazettePeople(db, familyId, null)
  const paid = open ? null : new Set(await runningGazetteRecipients(db, familyId, issueId))
  const chosen = paid ? members.filter((member) => paid.has(member.id)) : members
  const ids = chosen.map((member) => member.id)
  const states = await addressStates(db, ids)
  const typist = open ? posterId : undefined
  const typed = typist ? await addressesTypedBy(db, typist, ids) : null
  return chosen.map((member) => {
    const addressState = states.get(member.id) ?? null
    const recipient: PostRecipient = { id: member.id, name: member.name, addressState }
    if (!typed || member.id === typist) return recipient
    // A member with none may be given one; one this poster typed they may correct.
    const mine = typed.get(member.id)
    if (!addressState) recipient.typing = { address: null }
    else if (mine) recipient.typing = { address: mine }
    return recipient
  })
}
