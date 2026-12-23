// What is not kept of a gift note, and of the people a gift was for who have no
// account to delete. The nightly sweep, and the deletion of a giver's account.
//
// - Written and never paid for: gone GIFT_UNPAID_DAYS after it was last touched.
// - Stopped or failed, and paid for: its words and pages go after GIFT_SETTLED_DAYS.
// - Handed over: what is left of it goes with the household it went ahead of,
//   and from then the same person may be given another.
// - An account deleted elsewhere: norandel shares this database and may run
//   older code, so the sweep also looks for givers who are no longer there.

import {
  and,
  eq,
  exists,
  inArray,
  isNotNull,
  isNull,
  like,
  lt,
  not,
  notInArray,
  or,
  sql,
} from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { ExtensionDb } from '#server/utils/extensions'

import { GIFT_SETTLED_DAYS, GIFT_UNPAID_DAYS } from '../../shared/utils/gift-types'
import type { PrintStore } from './gazette-proof'

const {
  giftNotes,
  printAddresses,
  roomGazetteHouseholds: households,
  roomPostPeople: people,
  users,
} = tables

const DAY = 24 * 60 * 60 * 1000
/** Rows deleted by id bind one value each, and a statement to D1 takes a hundred. */
export const PRINT_PURGE_BATCH = 90

/** True of a note whose household exists: the giver has paid, whatever became of it since. */
export const giftNotePaidFor = (db: ExtensionDb) =>
  exists(
    db
      .select({ one: sql`1` })
      .from(households)
      .where(
        or(
          eq(households.id, giftNotes.householdId),
          and(
            eq(households.familyId, giftNotes.familyId),
            eq(households.paidBy, giftNotes.giverId),
            eq(households.forUser, giftNotes.recipientId),
          ),
        ),
      ),
  )

export const deletedAccounts = (db: ExtensionDb) =>
  db.select({ id: users.id }).from(users).where(like(users.email, 'deleted-%@deleted.invalid'))

export async function purgeGiftNotes(
  db: ExtensionDb,
  store: Pick<PrintStore, 'remove'>,
  options: { now?: number; limit?: number } = {},
): Promise<{ count: number; truncated: boolean }> {
  const { now = Date.now() } = options
  const limit = Math.min(options.limit ?? PRINT_PURGE_BATCH, PRINT_PURGE_BATCH)
  const before = (days: number) => lt(giftNotes.updatedAt, new Date(now - days * DAY))
  const paidFor = giftNotePaidFor(db)
  const over = await db
    .select({ id: giftNotes.id, proofKey: giftNotes.proofKey })
    .from(giftNotes)
    .where(
      or(
        and(
          not(paidFor),
          inArray(giftNotes.status, ['draft', 'approved', 'stopped', 'failed']),
          before(GIFT_UNPAID_DAYS),
        ),
        and(
          not(paidFor),
          inArray(giftNotes.status, ['printing', 'posted', 'returned']),
          before(GIFT_SETTLED_DAYS),
        ),
        inArray(giftNotes.giverId, deletedAccounts(db)),
      ),
    )
    .limit(limit)
  const blank = await db
    .select({ id: giftNotes.id, proofKey: giftNotes.proofKey })
    .from(giftNotes)
    .where(
      and(
        paidFor,
        inArray(giftNotes.status, ['stopped', 'failed']),
        or(isNotNull(giftNotes.proofKey), sql`${giftNotes.words} <> ''`),
        before(GIFT_SETTLED_DAYS),
      ),
    )
    .limit(limit)

  const keys = [...over, ...blank].flatMap((row) => (row.proofKey ? [row.proofKey] : []))
  if (keys.length) await store.remove(keys)
  if (over.length) {
    await db.delete(giftNotes).where(
      inArray(
        giftNotes.id,
        over.map((row) => row.id),
      ),
    )
  }
  if (blank.length) {
    await db
      .update(giftNotes)
      .set({ greeting: '', words: '', signed: '', photoId: null, proofKey: null, readAt: null })
      .where(
        inArray(
          giftNotes.id,
          blank.map((row) => row.id),
        ),
      )
  }
  return {
    count: over.length + blank.length,
    truncated: over.length === limit || blank.length === limit,
  }
}

/** Addresses of people who had no account and are no longer on record, and of accounts now gone. */
export async function purgeOrphanAddresses(
  db: ExtensionDb,
  options: { limit?: number } = {},
): Promise<{ count: number; truncated: boolean }> {
  const { limit = 200 } = options
  const orphans = db
    .select({ id: printAddresses.id })
    .from(printAddresses)
    .where(
      and(
        notInArray(
          printAddresses.userId,
          db.select({ id: people.id }).from(people).where(isNull(people.joinedAt)),
        ),
        or(
          notInArray(printAddresses.userId, db.select({ id: users.id }).from(users)),
          inArray(printAddresses.userId, deletedAccounts(db)),
        ),
      ),
    )
    .limit(limit)
  const gone = await db
    .delete(printAddresses)
    .where(inArray(printAddresses.id, orphans))
    .returning({ id: printAddresses.id })
  return { count: gone.length, truncated: gone.length === limit }
}

/**
 * Part of an account's deletion. The notes they gave go, but for what has been
 * handed over, which stays without them, as a gazette they posted does. One on
 * its way to them stays its giver's, naming nobody. The address of someone who
 * only got post through them goes too, unless someone else pays for a gazette
 * for them.
 */
export const giftNotesOfDeleted = (db: ExtensionDb, userId: string) => [
  db
    .delete(giftNotes)
    .where(
      and(
        eq(giftNotes.giverId, userId),
        inArray(giftNotes.status, ['draft', 'approved', 'sending', 'stopped', 'failed']),
      ),
    ),
  db.update(giftNotes).set({ giverId: null }).where(eq(giftNotes.giverId, userId)),
  db.update(giftNotes).set({ recipientId: null }).where(eq(giftNotes.recipientId, userId)),
  db.delete(printAddresses).where(
    and(
      eq(printAddresses.typedBy, userId),
      notInArray(printAddresses.userId, db.select({ id: users.id }).from(users)),
      notInArray(
        printAddresses.userId,
        db
          .select({ id: households.forUser })
          .from(households)
          .where(and(isNotNull(households.forUser), sql`${households.paidBy} <> ${userId}`)),
      ),
    ),
  ),
]
