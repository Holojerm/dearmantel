// What billing hands over when a checkout has been paid: if it was for a
// family's gazette, keep the household. Registered by the room's plugin.
//
// One Stripe account sells several apps and every one of them hears about
// every checkout, so this acts only on a session that carries the family it
// was started for (GAZETTE_FAMILY_KEY, set by this layer's checkout route).
// Nothing thrown here may name the address: the message is logged.

import type { CompletedCheckout } from '#layers/billing/server/utils/checkout-completed'

import { roomFamily, type RoomDb } from './room-families'
import { recordGazetteHousehold } from './room-gazette-post'

/** The session metadata key that names the family a gazette checkout is for. */
export const GAZETTE_FAMILY_KEY = 'gazetteFamily'

export async function gazetteCheckoutCompleted(
  db: RoomDb,
  checkout: CompletedCheckout,
): Promise<'not-ours' | 'recorded' | 'exists'> {
  const familyId = checkout.metadata[GAZETTE_FAMILY_KEY]
  if (!familyId) return 'not-ours'
  if (!checkout.userId || !checkout.subscriptionId) {
    throw new Error('a gazette checkout came without its payer or its subscription')
  }
  if (!(await roomFamily(db, checkout.userId, familyId))) {
    throw new Error('a gazette checkout names a family its payer is not in')
  }
  if (!checkout.shipping) throw new Error('a gazette checkout came without an address')
  const result = await recordGazetteHousehold(db, {
    familyId,
    paidBy: checkout.userId,
    billingRef: checkout.subscriptionId,
    shipping: checkout.shipping,
  })
  if (result === 'incomplete') throw new Error('a gazette checkout came with half an address')
  return result
}
