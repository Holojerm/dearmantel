// The reminder before a yearly subscription to the gazette by post renews.
//
// Renewal starts on for the gazette (owner, 2026-12-05), and a year is long
// enough to forget. So the person who pays is told once, by email,
// GAZETTE_RENEWAL_NOTICE_DAYS before the day: the day, the amount, and that
// cancelling is one button on the gazette page. Stripe's own reminder is an
// account setting shared by every app on the account, cannot be kept to yearly
// plans or to this product, and links to one page for all of them, so it is
// left off and this is sent instead.
//
// Only a yearly household whose subscription is running and will renew. A
// monthly one is not announced, nor one already set to end. A household from
// before the plan was recorded is skipped. The row remembers the renewal day
// it announced, so the next year's is announced again and this year's is not.
// It is marked only once the email has been handed over: a failed night is
// tried again the next, and twice is better than not at all.

import { and, eq, gt, inArray, isNull, lt, lte, ne, or } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { ACTIVE_STATUSES } from '#layers/billing/server/utils/entitlements'

import { GAZETTE_RENEWAL_NOTICE_DAYS } from '../../shared/utils/room-gazette-post'
import type { RoomDb } from './room-families'

const { roomGazetteHouseholds: households, entitlements, users } = tables

const DAY_MS = 24 * 60 * 60 * 1000

export interface DueGazetteRenewal {
  householdId: string
  familyId: string
  paidBy: string
  email: string
  name: string
  priceId: string | null
  renewsAt: Date
}

/** The yearly households that renew within the notice and have not been told of it. */
export async function dueGazetteRenewals(db: RoomDb, now: number): Promise<DueGazetteRenewal[]> {
  const rows = await db
    .select({
      householdId: households.id,
      familyId: households.familyId,
      paidBy: households.paidBy,
      email: users.email,
      name: users.name,
      priceId: households.priceId,
      renewsAt: entitlements.currentPeriodEnd,
    })
    .from(households)
    .innerJoin(entitlements, eq(entitlements.billingRef, households.billingRef))
    .innerJoin(users, eq(users.id, households.paidBy))
    .where(
      and(
        eq(households.plan, 'yearly'),
        inArray(entitlements.status, ACTIVE_STATUSES),
        or(
          isNull(entitlements.scheduledChangeAction),
          ne(entitlements.scheduledChangeAction, 'cancel'),
        ),
        gt(entitlements.currentPeriodEnd, new Date(now)),
        lte(entitlements.currentPeriodEnd, new Date(now + GAZETTE_RENEWAL_NOTICE_DAYS * DAY_MS)),
        or(
          isNull(households.renewalRemindedFor),
          lt(households.renewalRemindedFor, entitlements.currentPeriodEnd),
        ),
      ),
    )
    .orderBy(entitlements.currentPeriodEnd, households.id)
  return rows.flatMap((row) => (row.renewsAt ? [{ ...row, renewsAt: row.renewsAt }] : []))
}

export async function markGazetteRenewalReminded(
  db: RoomDb,
  householdId: string,
  renewsAt: Date,
): Promise<void> {
  await db
    .update(households)
    .set({ renewalRemindedFor: renewsAt })
    .where(eq(households.id, householdId))
}

export interface GazetteRenewalNotice {
  to: string
  name: string
  familyId: string
  /** Null when the payer is no longer in the family. */
  familyName: string | null
  renewsAt: Date
  /** In the currency's smallest unit, before tax. */
  amount: number
  currency: string
}

export interface GazetteRenewalDeps {
  now: number
  /** What the household's Stripe price charges. Throws when Stripe does not answer. */
  price: (priceId: string) => Promise<{
    unitAmount: number | null
    currency: string
    interval: string | null
  }>
  familyName: (userId: string, familyId: string) => Promise<string | null>
  /** Hands the email over. False when it could not be. */
  send: (notice: GazetteRenewalNotice) => Promise<boolean>
}

export interface GazetteRenewalReport {
  reminded: number
  /** Not sent tonight; tried again tomorrow. */
  failed: number
  /** No yearly price on record for the household: nothing true could be said. */
  skipped: number
}

/** Tell each due payer once. Never throws for one household's failure. */
export async function remindGazetteRenewals(
  db: RoomDb,
  deps: GazetteRenewalDeps,
): Promise<GazetteRenewalReport> {
  const report: GazetteRenewalReport = { reminded: 0, failed: 0, skipped: 0 }
  for (const due of await dueGazetteRenewals(db, deps.now)) {
    if (!due.priceId) {
      report.skipped += 1
      continue
    }
    try {
      const price = await deps.price(due.priceId)
      if (price.unitAmount === null || price.interval !== 'year') {
        report.skipped += 1
        continue
      }
      const sent = await deps.send({
        to: due.email,
        name: due.name,
        familyId: due.familyId,
        familyName: await deps.familyName(due.paidBy, due.familyId),
        renewsAt: due.renewsAt,
        amount: price.unitAmount,
        currency: price.currency,
      })
      if (!sent) {
        report.failed += 1
        continue
      }
      await markGazetteRenewalReminded(db, due.householdId, due.renewsAt)
      report.reminded += 1
    } catch {
      report.failed += 1
    }
  }
  return report
}
