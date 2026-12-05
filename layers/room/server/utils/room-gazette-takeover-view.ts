// What the paying page shows about takeovers (room-gazette-takeover.ts): the
// running households others in the family pay for, and who is set to take
// over which. A member who does not pay sees who a gazette is posted to (a
// name and a state) and who pays for it, so they can offer to.

import { and, eq, inArray } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { ACTIVE_STATUSES } from '#layers/billing/server/utils/entitlements'

import type {
  GazetteOtherHousehold,
  GazettePlan,
  GazetteTakeover,
} from '../../shared/utils/room-gazette-post'
import type { RoomDb } from './room-families'
import { gazetteRecipientOf } from './room-gazette-addresses'
import { gazetteFurtherHousehold } from './room-gazette-post'
import { GAZETTE_TAKEOVER_LEAD_MS } from './room-gazette-takeover'
import { GAZETTE_SOMEONE } from './room-gazette-takeover-deps'

const { roomGazetteHouseholds: households, roomGazetteTakeovers: takeovers, entitlements } = tables

export interface GazetteTakeoverViewDeps {
  now: number
  /** The names the members of the family chose, by account. */
  names: Map<string, string>
  /** The state each member's address is in, for those who have one. */
  states: Map<string, string>
  /** What a household taken over now would be charged, at the plain or the lower prices. */
  offer: (further: boolean) => Promise<{ plans: GazettePlan[]; further: boolean }>
  /** What one Stripe price charges, or null when it cannot be read. */
  price: (priceId: string) => Promise<Pick<GazettePlan, 'amount' | 'currency'> | null>
}

export interface GazetteTakeoverView {
  others: GazetteOtherHousehold[]
  /** The takeover waiting on each household this person pays for, by household. */
  waiting: Map<string, GazetteTakeover>
}

export async function gazetteTakeoverView(
  db: RoomDb,
  familyId: string,
  userId: string,
  deps: GazetteTakeoverViewDeps,
): Promise<GazetteTakeoverView> {
  const scheduled = await db
    .select()
    .from(takeovers)
    .where(and(eq(takeovers.familyId, familyId), eq(takeovers.state, 'scheduled')))
  const byHousehold = new Map(scheduled.map((takeover) => [takeover.householdId, takeover]))
  const name = (id: string) => deps.names.get(id) ?? GAZETTE_SOMEONE

  const waiting = new Map<string, GazetteTakeover>()
  for (const takeover of scheduled) {
    if (takeover.fromUser !== userId) continue
    waiting.set(takeover.householdId, {
      by: name(takeover.toUser),
      startsAt: takeover.startsAt.toISOString(),
    })
  }

  const running = await db
    .select({ household: households, until: entitlements.currentPeriodEnd })
    .from(households)
    .innerJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(and(eq(households.familyId, familyId), inArray(entitlements.status, ACTIVE_STATUSES)))
    .orderBy(households.createdAt, households.id)

  const others: GazetteOtherHousehold[] = []
  for (const { household, until } of running) {
    if (household.paidBy === userId || !until) continue
    const base = {
      id: household.id,
      for: gazetteRecipientOf(household.forUser, deps.names, deps.states),
      paidBy: name(household.paidBy),
      until: until.toISOString(),
      plans: [],
      further: false,
      plan: null,
      by: null,
    }
    const takeover = byHousehold.get(household.id)
    if (takeover?.toUser === userId) {
      const price = await deps.price(takeover.priceId)
      const plan = takeover.plan === 'yearly' ? 'yearly' : 'monthly'
      others.push({ ...base, takeover: 'mine', plan: price ? { id: plan, ...price } : null })
    } else if (takeover) {
      others.push({ ...base, takeover: 'taken', by: name(takeover.toUser) })
    } else if (until.getTime() - deps.now < GAZETTE_TAKEOVER_LEAD_MS) {
      others.push({ ...base, takeover: 'soon' })
    } else {
      const { further } = await gazetteFurtherHousehold(db, familyId, userId, household.id)
      const offer = await deps.offer(further)
      // Nothing for sale: nothing to offer.
      if (offer.plans.length) others.push({ ...base, takeover: 'open', ...offer })
    }
  }
  return { others, waiting }
}
