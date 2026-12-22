// What billing hands over when a checkout has been paid: if it was for a
// family's gazette, keep the household. Registered by the room's plugin.
//
// Checkout takes no address: the household is a member of the family
// (GAZETTE_FOR_KEY), and each copy goes to that member's own saved address.
//
// One Stripe account sells several apps and every one of them hears about
// every checkout, so this acts only on a session that carries the family it
// was started for (GAZETTE_FAMILY_KEY, set by this layer's checkout route).

import type { CompletedCheckout } from '#layers/billing/server/utils/checkout-completed'

import { roomFamily, type RoomDb } from './room-families'
import { recordGazetteHousehold } from './room-gazette-post'
import { whoIsNow } from './room-post-people'
import { scheduleGazetteTakeover, type GazetteTakeoverDeps } from './room-gazette-takeover'

/** The session metadata key that names the family a gazette checkout is for. */
export const GAZETTE_FAMILY_KEY = 'gazetteFamily'
/** The plan (`monthly`, `yearly`) and the Stripe price the checkout route sold. */
export const GAZETTE_PLAN_KEY = 'gazettePlan'
export const GAZETTE_PRICE_KEY = 'gazettePrice'
/** The member of the family the household is posted to. */
export const GAZETTE_FOR_KEY = 'gazetteFor'
/**
 * On a checkout that takes over paying for a household that already exists:
 * the household, and the moment (Unix seconds) its first charge was set for.
 */
export const GAZETTE_TAKEOVER_KEY = 'gazetteTakeover'
export const GAZETTE_STARTS_KEY = 'gazetteStarts'

export async function gazetteCheckoutCompleted(
  db: RoomDb,
  checkout: CompletedCheckout,
  /** Needed only for a takeover; without it one is refused loudly. */
  takeover?: { deps: GazetteTakeoverDeps; now: number },
): Promise<'not-ours' | 'recorded' | 'exists' | 'scheduled' | 'refused'> {
  const familyId = checkout.metadata[GAZETTE_FAMILY_KEY]
  if (!familyId) return 'not-ours'
  if (!checkout.userId || !checkout.subscriptionId) {
    throw new Error('a gazette checkout came without its payer or its subscription')
  }
  const householdId = checkout.metadata[GAZETTE_TAKEOVER_KEY]
  if (householdId) {
    const plan = checkout.metadata[GAZETTE_PLAN_KEY]
    const priceId = checkout.metadata[GAZETTE_PRICE_KEY]
    const starts = Number(checkout.metadata[GAZETTE_STARTS_KEY])
    if ((plan !== 'monthly' && plan !== 'yearly') || !priceId || !Number.isInteger(starts)) {
      throw new Error('a gazette takeover checkout came without its plan, price or day')
    }
    if (!takeover) throw new Error('a gazette takeover checkout came with nothing to settle it')
    return await scheduleGazetteTakeover(
      db,
      {
        familyId,
        householdId,
        userId: checkout.userId,
        billingRef: checkout.subscriptionId,
        plan,
        priceId,
        startsAt: new Date(starts * 1000),
        now: takeover.now,
      },
      takeover.deps,
    )
  }
  if (!(await roomFamily(db, checkout.userId, familyId))) {
    throw new Error('a gazette checkout names a family its payer is not in')
  }
  const plan = checkout.metadata[GAZETTE_PLAN_KEY]
  return recordGazetteHousehold(db, {
    familyId,
    paidBy: checkout.userId,
    // A checkout begun before households were members names nobody: it was
    // the payer's own.
    // Someone who only got post may have joined while Stripe's page was open.
    forUser: await whoIsNow(db, checkout.metadata[GAZETTE_FOR_KEY] || checkout.userId),
    billingRef: checkout.subscriptionId,
    plan: plan === 'monthly' || plan === 'yearly' ? plan : null,
    priceId: checkout.metadata[GAZETTE_PRICE_KEY] || null,
  })
}
