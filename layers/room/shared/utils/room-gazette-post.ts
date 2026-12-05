// The gazette by post: a printed gazette posted to one household each month.
// Shared by the server and the page.

import type { RoomFamily } from './room-types'

export type GazettePlanId = 'monthly' | 'yearly'

export interface GazettePlan {
  id: GazettePlanId
  /** What Stripe charges, in the currency's smallest unit, before tax. */
  amount: number
  /** Lowercase ISO 4217. */
  currency: string
}

/**
 * - `starting`: paid for; the subscription has not reached us yet.
 * - `running`: paid up to `until`.
 * - `late`: a renewal payment failed and is being tried again.
 * - `ended`: over. The address is deleted `GAZETTE_ADDRESS_KEPT_DAYS` later.
 */
export type GazetteHouseholdState = 'starting' | 'running' | 'late' | 'ended'

/** One household, as the person who pays for it sees it. */
export interface GazetteHousehold {
  id: string
  recipient: string
  line1: string
  line2: string | null
  city: string
  region: string | null
  postalCode: string
  country: string
  state: GazetteHouseholdState
  /** The day the paid period ends. Null until the subscription reaches us. */
  until: string | null
  /** Whether it will be charged again on `until`. */
  renews: boolean
  /** Set when someone else in the family pays for it from a day. */
  takeover: GazetteTakeover | null
}

/** Someone else in the family is set to pay for a household from a day. */
export interface GazetteTakeover {
  /** Who, by the name they chose in the family. */
  by: string
  /** The moment paying changes hands: when the paid time ends. */
  startsAt: string
}

/**
 * A running household someone else pays for, as another member of the family
 * sees it: the name it is posted to and who pays, never the address.
 */
export interface GazetteOtherHousehold {
  id: string
  recipient: string
  /** Who pays for it now, by the name they chose in the family. */
  paidBy: string
  /** When what they paid for runs out: the day paying would change hands. */
  until: string
  /**
   * - `open`: the reader can take over paying; `plans` say what it would cost.
   * - `soon`: `until` is too close to change who pays before it.
   * - `mine`: the reader takes over on `until`, at `plan`.
   * - `taken`: `by` does.
   */
  takeover: 'open' | 'soon' | 'mine' | 'taken'
  /** What the reader would be charged from `until`. Empty unless `open`. */
  plans: GazettePlan[]
  /** True when `plans` are the lower prices of a further household. */
  further: boolean
  /** What the reader will be charged. Null unless `mine`. */
  plan: GazettePlan | null
  /** Who takes over. Null unless `taken`. */
  by: string | null
}

export interface GazettePost {
  family: RoomFamily
  /** False when nothing is for sale here: no prices are set. */
  available: boolean
  /** What a household started now would be charged. */
  plans: GazettePlan[]
  /**
   * True when `plans` are the lower prices of a further household: this person
   * already pays for a running household in any family, or a household of this
   * family already has a running subscription, whoever pays for it.
   */
  further: boolean
  /** True when this person pays for a running household, in any family. */
  paysAlready: boolean
  /**
   * What a further household would be charged, where that is less than
   * `plans`. Empty when `plans` already are those prices.
   */
  furtherPlans: GazettePlan[]
  /** ISO codes of the countries it can be posted to. */
  countries: string[]
  /** The households this person pays for. Only they see the address. */
  mine: GazetteHousehold[]
  /** The running households others in the family pay for. */
  others: GazetteOtherHousehold[]
  /** The other people in the family, whom a payer can ask to pay instead. */
  members: { id: string; name: string }[]
}

/**
 * How long an address is kept after its subscription ends, so the last issue
 * that was paid for can still be posted. The privacy page says this number.
 */
export const GAZETTE_ADDRESS_KEPT_DAYS = 45

/**
 * How long before a yearly subscription renews its payer is told, once, by
 * email. Monthly ones are not announced. Eighteen days, so a night the task
 * misses still leaves more than a fortnight's notice.
 */
export const GAZETTE_RENEWAL_NOTICE_DAYS = 18

/**
 * How much paid time must be left to change who pays before it runs out, in
 * days. Stripe needs two to set a first charge for a later day, and a
 * checkout page stays open for one (room-gazette-takeover.ts).
 */
export const GAZETTE_TAKEOVER_LEAD_DAYS = 3

/** "$10" or "$10.50": the amount as a person reads it. */
export function gazettePrice(plan: Pick<GazettePlan, 'amount' | 'currency'>): string {
  const whole = plan.amount % 100 === 0
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: plan.currency.toUpperCase(),
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(plan.amount / 100)
}
