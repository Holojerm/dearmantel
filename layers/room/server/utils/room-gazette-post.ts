// The households the printed gazette is posted to.
//
// A row is written when Stripe says a checkout for a family's gazette has been
// paid (the plugin registers `recordGazetteHousehold` with billing). It holds
// who pays, for which family, and the address. Whether the subscription is
// running is never copied here: it is read from billing's `entitlements` row
// with the same ref, so a refund, a failed card or a cancellation shows without
// this file hearing about it.
//
// The address is kept to post the gazette and for nothing else. It is deleted
// GAZETTE_ADDRESS_KEPT_DAYS after the subscription ends (the nightly purge),
// and at once when the person who pays deletes their account.

import { and, count, eq, inArray, isNull, lt, ne, or } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import {
  ACTIVE_STATUSES,
  BILLING_TERMINAL_STATUSES,
} from '#layers/billing/server/utils/entitlements'

import {
  GAZETTE_ADDRESS_KEPT_DAYS,
  type GazetteHousehold,
  type GazetteHouseholdState,
  type GazettePlanId,
} from '../../shared/utils/room-gazette-post'
import type { RoomDb } from './room-families'

const { roomGazetteHouseholds: households, entitlements } = tables

const DAY_MS = 24 * 60 * 60 * 1000

/** The address Stripe's checkout collected, as billing hands it over. */
export interface GazetteShipping {
  name: string | null
  line1: string | null
  line2: string | null
  city: string | null
  state: string | null
  postalCode: string | null
  country: string | null
}

export interface NewGazetteHousehold {
  familyId: string
  paidBy: string
  /** The Stripe subscription, `sub_…`. */
  billingRef: string
  shipping: GazetteShipping
  /** What the checkout route sold: the plan and its Stripe price. */
  plan?: GazettePlanId | null
  priceId?: string | null
}

/**
 * Keep the household a paid checkout was for. Safe to call twice for the same
 * subscription: the first address stands. `incomplete` when the address has no
 * street, city, postcode or country, which nothing could be posted to.
 */
export async function recordGazetteHousehold(
  db: RoomDb,
  input: NewGazetteHousehold,
): Promise<'recorded' | 'exists' | 'incomplete'> {
  const { name, line1, line2, city, state, postalCode, country } = input.shipping
  if (!line1 || !city || !postalCode || !country) return 'incomplete'
  const inserted = await db
    .insert(households)
    .values({
      familyId: input.familyId,
      paidBy: input.paidBy,
      billingRef: input.billingRef,
      recipient: name?.trim() || 'The household',
      line1,
      line2: line2 || null,
      city,
      region: state || null,
      postalCode,
      country,
      plan: input.plan ?? null,
      priceId: input.priceId ?? null,
    })
    .onConflictDoNothing({ target: households.billingRef })
    .returning({ id: households.id })
  return inserted.length ? 'recorded' : 'exists'
}

interface SubscriptionRow {
  status: string | null
  currentPeriodEnd: Date | null
  scheduledChangeAction: string | null
}

function stateOf(row: SubscriptionRow): GazetteHouseholdState {
  if (row.status === null) return 'starting'
  if (ACTIVE_STATUSES.includes(row.status)) return 'running'
  if ((BILLING_TERMINAL_STATUSES as readonly string[]).includes(row.status)) return 'ended'
  return 'late'
}

const joined = (db: RoomDb) =>
  db
    .select({
      household: households,
      status: entitlements.status,
      currentPeriodEnd: entitlements.currentPeriodEnd,
      scheduledChangeAction: entitlements.scheduledChangeAction,
    })
    .from(households)
    .leftJoin(entitlements, eq(entitlements.billingRef, households.billingRef))

/** The households one person pays for in one family, oldest first. */
export async function gazetteHouseholdsPaidBy(
  db: RoomDb,
  familyId: string,
  userId: string,
): Promise<(Omit<GazetteHousehold, 'takeover'> & { billingRef: string })[]> {
  const rows = await joined(db)
    .where(and(eq(households.familyId, familyId), eq(households.paidBy, userId)))
    .orderBy(households.createdAt, households.id)
  return rows.map(({ household, ...subscription }) => {
    const state = stateOf(subscription)
    return {
      id: household.id,
      billingRef: household.billingRef,
      recipient: household.recipient,
      line1: household.line1,
      line2: household.line2,
      city: household.city,
      region: household.region,
      postalCode: household.postalCode,
      country: household.country,
      state,
      until: subscription.currentPeriodEnd?.toISOString() ?? null,
      renews: state !== 'ended' && subscription.scheduledChangeAction !== 'cancel',
    }
  })
}

/**
 * True while any household of this family has a running subscription to the
 * gazette by post, whoever pays for it. One of the two things that make a
 * household started now a further one (`gazetteFurtherHousehold`).
 */
export async function familyGazetteRunning(
  db: RoomDb,
  familyId: string,
  /** A household to leave out: the one being taken over (room-gazette-takeover.ts). */
  except?: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: households.id })
    .from(households)
    .innerJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(
      and(
        eq(households.familyId, familyId),
        inArray(entitlements.status, ACTIVE_STATUSES),
        except ? ne(households.id, except) : undefined,
      ),
    )
    .limit(1)
  return Boolean(row)
}

/**
 * True while this person pays for a household with a running subscription to
 * the gazette by post, in any family.
 */
export async function payerGazetteRunning(db: RoomDb, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: households.id })
    .from(households)
    .innerJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(and(eq(households.paidBy, userId), inArray(entitlements.status, ACTIVE_STATUSES)))
    .limit(1)
  return Boolean(row)
}

/**
 * Whether a household this person started paying for now, in this family,
 * would be a further one and pay the lower price (room-gazette-plans.ts). It
 * is billed by who pays (owner, 2026-12-05): the person already pays for a
 * running household in any family, or a household of this family is already
 * running, whoever pays for it. The page and the checkout route both ask here,
 * so what is shown is what is charged.
 *
 * `except` is a household this person is taking over paying for: it is the
 * one being priced, so it does not make itself a further one.
 */
export async function gazetteFurtherHousehold(
  db: RoomDb,
  familyId: string,
  userId: string,
  except?: string,
): Promise<{ further: boolean; paysAlready: boolean }> {
  const paysAlready = await payerGazetteRunning(db, userId)
  return {
    further: paysAlready || (await familyGazetteRunning(db, familyId, except)),
    paysAlready,
  }
}

/**
 * How many households of this family have a running subscription, whoever
 * pays: the first and each further one. It is how many households a month's
 * gazette may be printed and posted to (layers/print asks).
 */
export async function familyGazetteHouseholds(db: RoomDb, familyId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(households)
    .innerJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(and(eq(households.familyId, familyId), inArray(entitlements.status, ACTIVE_STATUSES)))
  return row?.total ?? 0
}

/**
 * The entitlement the room reads: a family with a running subscription to the
 * gazette by post has no photo cap.
 */
export const roomPhotoCapLifted = (db: RoomDb, familyId: string): Promise<boolean> =>
  familyGazetteRunning(db, familyId)

/**
 * Delete the households whose subscription ended more than
 * GAZETTE_ADDRESS_KEPT_DAYS ago, and any that never got a subscription at all
 * in that time. One bounded sweep.
 */
export async function purgeGazetteHouseholds(
  db: RoomDb,
  options: { now?: number; limit?: number } = {},
): Promise<{ count: number; truncated: boolean }> {
  const { now = Date.now(), limit = 500 } = options
  const cutoff = new Date(now - GAZETTE_ADDRESS_KEPT_DAYS * DAY_MS)
  const done = db
    .select({ id: households.id })
    .from(households)
    .leftJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(
      or(
        and(isNull(entitlements.id), lt(households.createdAt, cutoff)),
        and(
          inArray(entitlements.status, [...BILLING_TERMINAL_STATUSES]),
          lt(entitlements.updatedAt, cutoff),
        ),
      ),
    )
    .limit(limit)
  const deleted = await db
    .delete(households)
    .where(inArray(households.id, done))
    .returning({ id: households.id })
  return { count: deleted.length, truncated: deleted.length >= limit }
}
