// Someone else takes over paying for a household (owner, 2026-12-05).
//
// A member who is not paying presses "Pay for this myself", or the payer asks
// one to. The household and the member it is posted to stay; only who pays changes, and
// nobody is refunded: the new payer's subscription first charges at the
// moment the old payer's paid time ends, and the old one is set to end then.
//
// Stripe's Checkout can defer a first charge only as a trial that ends at a
// given moment, at least 48 hours after the session is made (billing's
// `trialEnd`). A session can be paid up to a day after it is made, so a
// takeover is offered only while the paid time has GAZETTE_TAKEOVER_LEAD_MS
// left. Closer than that the old subscription renews or ends as it would
// have, and the takeover is offered again after.
//
// Until the hand-over the household's row names the old payer and the old
// subscription, so it is counted once and posted once: the new subscription
// is `trialing` but no household points at it. The move itself is in
// room-gazette-handover.ts.

import { and, eq } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { ACTIVE_STATUSES } from '#layers/billing/server/utils/entitlements'

import {
  GAZETTE_TAKEOVER_LEAD_DAYS,
  type GazettePlanId,
} from '../../shared/utils/room-gazette-post'
import type { RoomGazetteHouseholdRow, RoomGazetteTakeoverRow } from '../db/schema'
import { roomFamily, type RoomDb } from './room-families'

const { roomGazetteHouseholds: households, roomGazetteTakeovers: takeovers, entitlements } = tables

/** Stripe's 48 hours, and the day a checkout page stays open. */
export const GAZETTE_TAKEOVER_LEAD_MS = GAZETTE_TAKEOVER_LEAD_DAYS * 24 * 60 * 60 * 1000

/** What the takeover code asks of Stripe and of the mail. Stubs in tests. */
export interface GazetteTakeoverDeps {
  /** Turn a subscription's renewal off (it ends at its paid time) or back on. */
  setRenewal: (subscriptionId: string, renew: boolean) => Promise<void>
  /** End a subscription now. One that is already over is not an error. */
  cancel: (subscriptionId: string) => Promise<unknown>
  /** Tell one of the two people. Never throws. */
  tell: (notice: GazetteTakeoverNotice) => Promise<void>
}

export interface GazetteTakeoverNotice {
  /**
   * - `scheduled`: to the old payer, that someone takes over.
   * - `undone`: to one of the two, that the other called it off.
   * - `ended`: to the new payer, that the household ended before the day.
   * - `withdrawn`: to the old payer, that the new subscription was cancelled
   *   somewhere else (an account deleted) and paying stays with them.
   */
  kind: 'scheduled' | 'undone' | 'ended' | 'withdrawn'
  /** Who is told, and the other of the two. */
  to: string
  other: string
  /** True when the person told is the one who was paying. */
  toOldPayer: boolean
  familyId: string
  /** The member the gazette is posted to; null when the household is gone or they are. */
  forUser: string | null
  /** The day paying changes hands, or would have. */
  startsAt: Date
  /** Whether the old subscription renews on that day once this is undone. */
  renews: boolean
}

export type GazetteTakeoverRefusal = 'not-found' | 'yours' | 'not-running' | 'taken' | 'too-soon'

export type GazetteTakeoverPlan =
  | { ok: false; reason: GazetteTakeoverRefusal }
  | {
      ok: true
      household: RoomGazetteHouseholdRow
      /** The moment the old payer's paid time ends and the new payer's starts. */
      startsAt: Date
      /** Whether the old subscription is set to renew at that moment. */
      renews: boolean
    }

/** The takeover waiting for a household, if there is one. */
export async function waitingGazetteTakeover(
  db: RoomDb,
  householdId: string,
): Promise<RoomGazetteTakeoverRow | null> {
  const [row] = await db
    .select()
    .from(takeovers)
    .where(and(eq(takeovers.householdId, householdId), eq(takeovers.state, 'scheduled')))
    .limit(1)
  return row ?? null
}

/**
 * Whether this person could take over paying for this household now, and from
 * when. The page, the checkout route and the paid checkout all ask here.
 * `leadMs` is how much paid time must be left: the full lead to start a
 * checkout, none to accept one that was started in time.
 */
export async function planGazetteTakeover(
  db: RoomDb,
  input: { familyId: string; householdId: string; userId: string; now: number; leadMs?: number },
): Promise<GazetteTakeoverPlan> {
  const { leadMs = GAZETTE_TAKEOVER_LEAD_MS } = input
  const [row] = await db
    .select({
      household: households,
      status: entitlements.status,
      until: entitlements.currentPeriodEnd,
      scheduledChangeAction: entitlements.scheduledChangeAction,
    })
    .from(households)
    .leftJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .where(and(eq(households.id, input.householdId), eq(households.familyId, input.familyId)))
    .limit(1)
  if (!row) return { ok: false, reason: 'not-found' }
  if (row.household.paidBy === input.userId) return { ok: false, reason: 'yours' }
  if (!row.status || !ACTIVE_STATUSES.includes(row.status) || !row.until) {
    return { ok: false, reason: 'not-running' }
  }
  if (await waitingGazetteTakeover(db, row.household.id)) return { ok: false, reason: 'taken' }
  if (row.until.getTime() - input.now < leadMs) return { ok: false, reason: 'too-soon' }
  return {
    ok: true,
    household: row.household,
    startsAt: row.until,
    renews: row.scheduledChangeAction !== 'cancel',
  }
}

export interface PaidGazetteTakeover {
  familyId: string
  householdId: string
  /** The new payer, and the subscription their checkout made (`sub_…`). */
  userId: string
  billingRef: string
  plan: GazettePlanId
  priceId: string
  /** The moment the checkout route set the first charge for. */
  startsAt: Date
  now: number
}

/**
 * A takeover's checkout has been completed: the new subscription exists and
 * charges nothing until `startsAt`. If the household can still be taken over
 * from that moment, set the old subscription to end then and keep the
 * takeover. If it cannot (someone else's checkout landed first, the old
 * subscription ended or moved its date), cancel the new subscription, which
 * has charged nothing. Safe to call twice for the same subscription.
 */
export async function scheduleGazetteTakeover(
  db: RoomDb,
  paid: PaidGazetteTakeover,
  deps: GazetteTakeoverDeps,
): Promise<'scheduled' | 'exists' | 'refused'> {
  const known = () =>
    db
      .select({ id: takeovers.id })
      .from(takeovers)
      .where(eq(takeovers.billingRef, paid.billingRef))
      .limit(1)
  if ((await known()).length) return 'exists'

  const plan = (await roomFamily(db, paid.userId, paid.familyId))
    ? await planGazetteTakeover(db, { ...paid, leadMs: 0 })
    : ({ ok: false, reason: 'not-found' } as const)
  // The first charge is fixed in Stripe at `paid.startsAt`: it has to be the
  // moment the old paid time ends, to the second, or somebody pays twice.
  if (!plan.ok || plan.startsAt.getTime() !== paid.startsAt.getTime()) {
    await deps.cancel(paid.billingRef)
    return 'refused'
  }

  const { household } = plan
  try {
    if (plan.renews) await deps.setRenewal(household.billingRef, false)
  } catch (error) {
    await deps.cancel(paid.billingRef)
    throw error
  }
  const inserted = await db
    .insert(takeovers)
    .values({
      householdId: household.id,
      familyId: household.familyId,
      fromUser: household.paidBy,
      fromRef: household.billingRef,
      toUser: paid.userId,
      billingRef: paid.billingRef,
      plan: paid.plan,
      priceId: paid.priceId,
      startsAt: plan.startsAt,
      restoreRenewal: plan.renews,
    })
    .onConflictDoNothing()
    .returning({ id: takeovers.id })
  if (!inserted.length) {
    if ((await known()).length) return 'exists'
    // Another member's checkout for this household landed in between. Theirs
    // stands, and it has already set the old subscription to end.
    await deps.cancel(paid.billingRef)
    return 'refused'
  }
  await deps.tell({
    kind: 'scheduled',
    to: household.paidBy,
    other: paid.userId,
    toOldPayer: true,
    familyId: household.familyId,
    forUser: household.forUser,
    startsAt: plan.startsAt,
    renews: plan.renews,
  })
  return 'scheduled'
}
