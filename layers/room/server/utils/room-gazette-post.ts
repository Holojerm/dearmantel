// The households the printed gazette is posted to.
//
// A row is written when Stripe says a checkout for a family's gazette has been
// paid (the plugin registers `recordGazetteHousehold` with billing). It holds
// who pays, for which family, and which member of the family it is posted to.
// It holds no address: each copy goes to that member's own saved address,
// read when it is posted (layers/print), so a member who moves gets the next
// one at the new address. Whether the subscription is running is never copied
// here: it is read from billing's `entitlements` row with the same ref, so a
// refund, a failed card or a cancellation shows without this file hearing
// about it.
//
// A row is deleted GAZETTE_HOUSEHOLD_KEPT_DAYS after the subscription ends
// (the nightly purge), and at once when the person who pays deletes their
// account.

import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import {
  ACTIVE_STATUSES,
  BILLING_TERMINAL_STATUSES,
} from '#layers/billing/server/utils/entitlements'

import {
  GAZETTE_HOUSEHOLD_KEPT_DAYS,
  type GazetteHouseholdState,
  type GazettePlanId,
} from '../../shared/utils/room-gazette-post'
import type { RoomDb } from './room-families'

const { roomGazetteHouseholds: households, entitlements } = tables

const DAY_MS = 24 * 60 * 60 * 1000

export interface NewGazetteHousehold {
  familyId: string
  paidBy: string
  /** The member it is posted to: the payer, or someone else in the family. */
  forUser: string
  /** The Stripe subscription, `sub_…`. */
  billingRef: string
  /** What the checkout route sold: the plan and its Stripe price. */
  plan?: GazettePlanId | null
  priceId?: string | null
}

// The columns from when Stripe's checkout took an address: blank, never read.
const NO_ADDRESS = {
  recipient: '',
  line1: '',
  line2: null,
  city: '',
  region: null,
  postalCode: '',
  country: '',
}

/**
 * Keep the household a paid checkout was for. Safe to call twice for the same
 * subscription: the first row stands.
 */
export async function recordGazetteHousehold(
  db: RoomDb,
  input: NewGazetteHousehold,
): Promise<'recorded' | 'exists'> {
  const inserted = await db
    .insert(households)
    .values({
      familyId: input.familyId,
      paidBy: input.paidBy,
      forUser: input.forUser,
      billingRef: input.billingRef,
      ...NO_ADDRESS,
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

/** One household as its payer's page reads it, before names and states are added. */
export interface PaidGazetteHousehold {
  id: string
  billingRef: string
  forUser: string | null
  state: GazetteHouseholdState
  until: string | null
  renews: boolean
}

/** The households one person pays for in one family, oldest first. */
export async function gazetteHouseholdsPaidBy(
  db: RoomDb,
  familyId: string,
  userId: string,
): Promise<PaidGazetteHousehold[]> {
  const rows = await joined(db)
    .where(and(eq(households.familyId, familyId), eq(households.paidBy, userId)))
    .orderBy(households.createdAt, households.id)
  return rows.map(({ household, ...subscription }) => {
    const state = stateOf(subscription)
    return {
      id: household.id,
      billingRef: household.billingRef,
      forUser: household.forUser,
      state,
      until: subscription.currentPeriodEnd?.toISOString() ?? null,
      renews: state !== 'ended' && subscription.scheduledChangeAction !== 'cancel',
    }
  })
}

// A subscription that has not ended: paid for and waiting for Stripe's row,
// running, or late. One of these per member per family at a time.
const notEnded = or(
  isNull(entitlements.status),
  notInArray(entitlements.status, [...BILLING_TERMINAL_STATUSES]),
)

/**
 * The members of a family who get the gazette by post now: a household for
 * them is paid for and has not ended. A second one for the same member is not
 * sold (the checkout route asks here). With `paidBy`, only those that person
 * pays for.
 */
export async function gazetteRecipients(
  db: RoomDb,
  familyId: string,
  paidBy?: string,
): Promise<string[]> {
  const rows = await db
    .selectDistinct({ forUser: households.forUser })
    .from(households)
    .leftJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(
      and(
        eq(households.familyId, familyId),
        isNotNull(households.forUser),
        paidBy ? eq(households.paidBy, paidBy) : undefined,
        notEnded,
      ),
    )
  return rows.map((row) => row.forUser!)
}

/**
 * A subscription a gazette may be posted on: a running one, or, for one month's
 * issue, one that ran until its paid time was up after that month was over. A
 * month's gazette is finished once the month is and posted in the next one, so
 * without this the last month somebody paid for would never come. One that was
 * refunded or ended early buys nothing (`gazettePaid` says the same).
 */
function paysFor(issueId?: string) {
  const running = inArray(entitlements.status, ACTIVE_STATUSES)
  const [year, month] = (issueId ?? '').split('-').map(Number)
  if (!year || !month) return running
  // Bought on the first, it ends on the first, by a clock that is not ours.
  const monthOver = new Date(Date.UTC(year, month, 1) - DAY_MS)
  return or(
    running,
    and(
      eq(entitlements.status, 'canceled'),
      gte(entitlements.currentPeriodEnd, monthOver),
      sql`${entitlements.currentPeriodEnd} <= ${entitlements.updatedAt} + ${ENDED_GRACE_MS / 1000}`,
    ),
  )
}

/**
 * The members of a family a gazette may be printed and posted to: those with a
 * household whose subscription is running, whoever pays, and with `issueId`
 * those it was paid for when that month ended.
 */
export async function runningGazetteRecipients(
  db: RoomDb,
  familyId: string,
  issueId?: string,
): Promise<string[]> {
  const rows = await db
    .selectDistinct({ forUser: households.forUser })
    .from(households)
    .innerJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(and(eq(households.familyId, familyId), isNotNull(households.forUser), paysFor(issueId)))
  return rows.map((row) => row.forUser!)
}

/**
 * Whether a household has been paid for, as something promised on the strength
 * of it should read it. `paid`: it is running, or ran until its paid time was
 * up. `wait`: the payment is late, or Stripe's word has not come. `over`: the
 * money went back, or it was ended before its time.
 */
export type GazettePaid = 'paid' | 'wait' | 'over'

// The clock of the event that ended it and Stripe's own period end differ a little.
const ENDED_GRACE_MS = 60 * 60 * 1000

export function gazettePaid(
  subscription: { status: string; currentPeriodEnd: Date | null; updatedAt: Date } | null,
): GazettePaid {
  if (!subscription) return 'wait'
  const { status, currentPeriodEnd, updatedAt } = subscription
  if (ACTIVE_STATUSES.includes(status)) return 'paid'
  if (!(BILLING_TERMINAL_STATUSES as readonly string[]).includes(status)) return 'wait'
  const ranOut =
    status === 'canceled' &&
    currentPeriodEnd !== null &&
    currentPeriodEnd.getTime() <= updatedAt.getTime() + ENDED_GRACE_MS
  return ranOut ? 'paid' : 'over'
}

/**
 * One person's household for a member or someone who only gets post, the latest
 * if there have been several, and whether it is paid for. With `id`, that
 * household, whoever pays for it now.
 */
export async function gazetteHouseholdFor(
  db: RoomDb,
  which: { id: string } | { familyId: string; paidBy: string; forUser: string },
): Promise<{ id: string; paid: GazettePaid } | null> {
  const [row] = await db
    .select({
      id: households.id,
      status: entitlements.status,
      currentPeriodEnd: entitlements.currentPeriodEnd,
      updatedAt: entitlements.updatedAt,
    })
    .from(households)
    .leftJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(
      'id' in which
        ? eq(households.id, which.id)
        : and(
            eq(households.familyId, which.familyId),
            eq(households.paidBy, which.paidBy),
            eq(households.forUser, which.forUser),
          ),
    )
    .orderBy(desc(households.createdAt), desc(households.id))
    .limit(1)
  if (!row) return null
  const { id, status, currentPeriodEnd, updatedAt } = row
  return {
    id,
    paid: gazettePaid(status && updatedAt ? { status, currentPeriodEnd, updatedAt } : null),
  }
}

/**
 * Everyone, in any family, a gazette is paid for and has not ended: their
 * address is kept while it is (layers/print's purge leaves these out). A
 * subquery, for `notInArray`.
 */
export const gazetteRecipientsKept = (db: RoomDb) =>
  db
    .select({ id: households.forUser })
    .from(households)
    .leftJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(and(isNotNull(households.forUser), notEnded))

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
 * pays: the first and each further one. With `issueId`, how many that month's
 * gazette may be printed and posted to (layers/print asks).
 */
export async function familyGazetteHouseholds(
  db: RoomDb,
  familyId: string,
  issueId?: string,
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(households)
    .innerJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(and(eq(households.familyId, familyId), paysFor(issueId)))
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
 * GAZETTE_HOUSEHOLD_KEPT_DAYS ago, and any that never got a subscription at all
 * in that time. One bounded sweep.
 */
export async function purgeGazetteHouseholds(
  db: RoomDb,
  options: { now?: number; limit?: number } = {},
): Promise<{ count: number; truncated: boolean }> {
  const { now = Date.now(), limit = 500 } = options
  const cutoff = new Date(now - GAZETTE_HOUSEHOLD_KEPT_DAYS * DAY_MS)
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
