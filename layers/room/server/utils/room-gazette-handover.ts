// The end of a takeover (room-gazette-takeover.ts): the hand-over day, or
// calling it off before then.
//
// On the day Stripe ends the old subscription and takes the new one's first
// charge, and tells billing about each in no fixed order. After every
// subscription event the room's plugin asks `settleGazetteTakeovers`, which
// moves the household to the new payer as soon as either has happened: the
// row then names the new payer and the new subscription, and the member it is
// posted to, its id and what was posted to it stay. If that first charge fails the
// household is the new payer's and reads `late` until Stripe's retries end,
// one way or the other; nothing goes back to the old payer, whose
// subscription is over.
//
// Before the day either of the two can call it off in one step: the new
// subscription is cancelled having charged nothing, and the old one renews
// again if it was going to. The same is done when the new subscription is
// cancelled anywhere else (its payer deleted their account), and when the
// household ends early (its payer deleted theirs, a refund).

import { and, eq, inArray, lt, ne, or } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { BILLING_TERMINAL_STATUSES } from '#layers/billing/server/utils/entitlements'

import { GAZETTE_HOUSEHOLD_KEPT_DAYS } from '../../shared/utils/room-gazette-post'
import type { RoomGazetteTakeoverRow } from '../db/schema'
import type { RoomDb } from './room-families'
import type { GazetteTakeoverDeps, GazetteTakeoverNotice } from './room-gazette-takeover'

const { roomGazetteHouseholds: households, roomGazetteTakeovers: takeovers, entitlements } = tables

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
// The old subscription ends at the hand-over to the second; an hour's grace
// for clocks. Any earlier and the household ended before its day.
const reached = (takeover: RoomGazetteTakeoverRow, now: number) =>
  now >= takeover.startsAt.getTime() - HOUR_MS
const over = (status: string) => (BILLING_TERMINAL_STATUSES as readonly string[]).includes(status)

async function subscription(db: RoomDb, billingRef: string) {
  const [row] = await db
    .select({ status: entitlements.status, action: entitlements.scheduledChangeAction })
    .from(entitlements)
    .where(eq(entitlements.billingRef, billingRef))
    .limit(1)
  return row ?? null
}

async function household(db: RoomDb, takeover: RoomGazetteTakeoverRow) {
  const [row] = await db
    .select()
    .from(households)
    .where(eq(households.id, takeover.householdId))
    .limit(1)
  // A household that has since been handed to someone else is not this one.
  return row && row.billingRef === takeover.fromRef ? row : null
}

/** Mark a waiting takeover. False when it was no longer waiting. */
async function close(db: RoomDb, id: string, state: 'done' | 'undone', now: number) {
  const closed = await db
    .update(takeovers)
    .set({ state, settledAt: new Date(now) })
    .where(and(eq(takeovers.id, id), eq(takeovers.state, 'scheduled')))
    .returning({ id: takeovers.id })
  return closed.length > 0
}

const notice = (
  takeover: RoomGazetteTakeoverRow,
  kind: GazetteTakeoverNotice['kind'],
  toOldPayer: boolean,
  forUser: string | null,
  renews: boolean,
): GazetteTakeoverNotice => ({
  kind,
  to: toOldPayer ? takeover.fromUser : takeover.toUser,
  other: toOldPayer ? takeover.toUser : takeover.fromUser,
  toOldPayer,
  familyId: takeover.familyId,
  forUser,
  startsAt: takeover.startsAt,
  renews,
})

/**
 * Call a takeover off: the new subscription ends having charged nothing, and
 * the old one renews again if it was going to. Every step can be repeated, so
 * a failure part way is finished by the next call or the next event.
 */
async function callOff(
  db: RoomDb,
  takeover: RoomGazetteTakeoverRow,
  deps: GazetteTakeoverDeps,
  options: { now: number; kind: GazetteTakeoverNotice['kind']; tellOldPayer: boolean },
): Promise<boolean> {
  await deps.cancel(takeover.billingRef)
  const row = await household(db, takeover)
  const old = row ? await subscription(db, takeover.fromRef) : null
  const restore = Boolean(takeover.restoreRenewal && old && !over(old.status))
  if (restore) await deps.setRenewal(takeover.fromRef, true)
  if (!(await close(db, takeover.id, 'undone', options.now))) return false
  await deps.tell(
    notice(takeover, options.kind, options.tellOldPayer, row?.forUser ?? null, restore),
  )
  return true
}

/** The household becomes the new payer's. One batch; false if it had moved. */
async function handOver(db: RoomDb, takeover: RoomGazetteTakeoverRow, now: number) {
  const [moved] = await db.batch([
    db
      .update(households)
      .set({
        paidBy: takeover.toUser,
        billingRef: takeover.billingRef,
        plan: takeover.plan,
        priceId: takeover.priceId,
        renewalRemindedFor: null,
      })
      .where(
        and(eq(households.id, takeover.householdId), eq(households.billingRef, takeover.fromRef)),
      )
      .returning({ id: households.id }),
    db
      .update(takeovers)
      .set({ state: 'done', settledAt: new Date(now) })
      .where(and(eq(takeovers.id, takeover.id), eq(takeovers.state, 'scheduled'))),
  ])
  return moved.length > 0
}

export interface SettleGazetteTakeovers {
  now: number
  /** Only the takeovers this subscription is either side of. */
  ref?: string
  /** True when `ref` has just ended, which its row may no longer be there to say. */
  ended?: boolean
}

/**
 * Bring every waiting takeover up to date with what Stripe has told billing.
 * Run after each subscription event; safe to run at any time.
 */
export async function settleGazetteTakeovers(
  db: RoomDb,
  options: SettleGazetteTakeovers,
  deps: GazetteTakeoverDeps,
): Promise<{ done: number; undone: number }> {
  const { now, ref, ended = false } = options
  const waiting = await db
    .select()
    .from(takeovers)
    .where(
      and(
        eq(takeovers.state, 'scheduled'),
        ref ? or(eq(takeovers.billingRef, ref), eq(takeovers.fromRef, ref)) : undefined,
      ),
    )
  const report = { done: 0, undone: 0 }
  for (const takeover of waiting) {
    const next = await subscription(db, takeover.billingRef)
    const old = await subscription(db, takeover.fromRef)
    const nextOver = next ? over(next.status) : ended && ref === takeover.billingRef
    const oldOver = old ? over(old.status) : true

    if (nextOver) {
      // Cancelled somewhere other than the page: paying stays where it was.
      const options = { now, kind: 'withdrawn', tellOldPayer: true } as const
      if (await callOff(db, takeover, deps, options)) report.undone += 1
    } else if (!(await household(db, takeover)) || (oldOver && !reached(takeover, now))) {
      // The household ended before the day. There is nothing to take over.
      const options = { now, kind: 'ended', tellOldPayer: false } as const
      if (await callOff(db, takeover, deps, options)) report.undone += 1
    } else if (oldOver || (next && next.status !== 'trialing')) {
      if (await handOver(db, takeover, now)) report.done += 1
    }
  }
  return report
}

/**
 * One of the two people calls a takeover off before its day. The other is
 * told. `too-late` once the day has come: the household is then the new
 * payer's, whose own cancel button is the way out.
 */
export async function undoGazetteTakeover(
  db: RoomDb,
  input: { familyId: string; householdId: string; userId: string; now: number },
  deps: GazetteTakeoverDeps,
): Promise<'undone' | 'not-found' | 'too-late'> {
  const [takeover] = await db
    .select()
    .from(takeovers)
    .where(
      and(
        eq(takeovers.householdId, input.householdId),
        eq(takeovers.familyId, input.familyId),
        eq(takeovers.state, 'scheduled'),
        or(eq(takeovers.fromUser, input.userId), eq(takeovers.toUser, input.userId)),
      ),
    )
    .limit(1)
  if (!takeover) return 'not-found'
  if (input.now >= takeover.startsAt.getTime()) return 'too-late'
  await callOff(db, takeover, deps, {
    now: input.now,
    kind: 'undone',
    tellOldPayer: input.userId === takeover.toUser,
  })
  return 'undone'
}

/**
 * Forget takeovers that were settled as long ago as an ended household is
 * kept. A waiting one is never deleted here: only its hand-over or
 * its undoing ends it. One bounded sweep.
 */
export async function purgeGazetteTakeovers(
  db: RoomDb,
  options: { now?: number; limit?: number } = {},
): Promise<{ count: number; truncated: boolean }> {
  const { now = Date.now(), limit = 500 } = options
  const cutoff = new Date(now - GAZETTE_HOUSEHOLD_KEPT_DAYS * DAY_MS)
  const settled = db
    .select({ id: takeovers.id })
    .from(takeovers)
    .where(and(ne(takeovers.state, 'scheduled'), lt(takeovers.settledAt, cutoff)))
    .limit(limit)
  const deleted = await db
    .delete(takeovers)
    .where(inArray(takeovers.id, settled))
    .returning({ id: takeovers.id })
  return { count: deleted.length, truncated: deleted.length >= limit }
}
