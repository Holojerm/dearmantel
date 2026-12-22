// The gazette by post: a printed gazette posted to one household each month.
// A household is a member of the family, and each copy goes to that member's
// own saved address. Shared by the server and the page.

import type { RoomFamily } from './room-types'
import { US_STATE_NAMES } from './us-states'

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
 * - `ended`: over. The row is deleted `GAZETTE_HOUSEHOLD_KEPT_DAYS` later.
 */
export type GazetteHouseholdState = 'starting' | 'running' | 'late' | 'ended'

/**
 * A member of the family a gazette can be posted to, as anyone but that
 * member sees them: the name they chose in the family and the state their
 * address is in, never the address. "Mom: address on file, Ohio".
 */
export interface GazetteRecipient {
  /** Their account. Null once they have deleted it. */
  id: string | null
  name: string
  /** The US state of their saved address (`OH`). Null when they have none. */
  addressState: string | null
}

/** A person's address whole, for them, or for a payer who typed it (`typed`). */
export interface GazetteAddress {
  id: string
  name: string
  line1: string
  line2: string | null
  city: string
  state: string
  zip: string
  /** True while someone else typed it and the person has not saved one themself. */
  typedForThem: boolean
}

/**
 * An address the payer may still set, because its member has not saved one
 * themself. `address` is what this payer typed, or null when someone who paid
 * before them did.
 */
export interface TypedGazetteAddress {
  address: GazetteAddress | null
}

/** One household, as the person who pays for it sees it. */
export interface GazetteHousehold {
  id: string
  /** Who it is posted to, by name and state. */
  for: GazetteRecipient
  /** Set until the member saves their own address. Null from then on. */
  typed: TypedGazetteAddress | null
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
 * sees it: who it is posted to and who pays, never the address.
 */
export interface GazetteOtherHousehold {
  id: string
  /** Who it is posted to, by name and state. */
  for: GazetteRecipient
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
  /** The households this person pays for. */
  mine: GazetteHousehold[]
  /** The running households others in the family pay for. */
  others: GazetteOtherHousehold[]
  /** The other people in the family, whom a payer can ask to pay instead. */
  members: { id: string; name: string }[]
  /**
   * Everyone in the family, this person first, and those who only get post,
   * whom a household can be
   * started for: `gets` is true when one is already paid for them.
   */
  recipients: (GazetteRecipient & {
    id: string
    gets: boolean
    you: boolean
    /** Has no account: they only get post. */
    postOnly: boolean
  })[]
  /** This person's own address. */
  myAddress: GazetteAddress | null
}

/**
 * How long a household, and a settled takeover of it, is kept after its
 * subscription ends, so the last issue that was paid for can still be posted.
 * Neither holds an address.
 */
export const GAZETTE_HOUSEHOLD_KEPT_DAYS = 45

/** "Mom: address on file, Ohio" without the name: what anyone but Mom is told. */
export function gazetteAddressNote(addressState: string | null): string {
  if (!addressState) return 'no address on file'
  return `address on file, ${US_STATE_NAMES[addressState] ?? addressState}`
}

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
