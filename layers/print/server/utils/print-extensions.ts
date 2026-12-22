// What print adds to an account, and what it does not keep. A person's
// address leaves with the account, and PRINT_ADDRESS_DAYS after it was last
// saved or posted with, unless a gazette is paid for them and has not ended;
// a proof leaves after a day. That is the one rule for addresses: the room's
// households hold none. A posted copy stays as a row with no person and no
// address on it, so the same issue is not posted twice and the printer's
// bill can be checked.

import { and, count, eq, inArray, isNotNull, isNull, lt, notInArray, or, sql } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { gazetteRecipientsKept } from '#layers/room/server/utils/room-gazette-post'

import { registerAccountContributor, registerPurgeContributor } from '#server/utils/extensions'

import type { PostalAddress } from '../../shared/utils/print-types'
import type { PrintStore } from './gazette-proof'
import { giftNotesOfDeleted, purgeGiftNotes, purgeOrphanAddresses } from './gift-purge'
import { TYPED_BY_GONE } from './print-addresses'

export const PRINT_ADDRESS_DAYS = 90
export const PRINT_PROOF_HOURS = 24

const DAY = 24 * 60 * 60 * 1000
// Each row costs a storage call or a batch entry; the cron runs again tomorrow.
const PRINT_PURGE_BATCH = 200

export interface AccountExportPrint {
  addresses: (PostalAddress & { kind: string; familyId: string | null })[]
  gazettes: {
    familyId: string
    issue: string
    status: string
    pages: number
    sentAt: string | null
  }[]
  /** Notes to go ahead of a gazette they gave. The words are here until it is posted. */
  giftNotes: {
    familyId: string
    status: string
    greeting: string
    words: string
    signed: string
    arriveBy: string | null
    sentAt: string | null
  }[]
}

declare module '#server/utils/extensions' {
  interface AccountExportSections {
    print: AccountExportPrint
  }
}

export function registerPrintExtensions(store: Pick<PrintStore, 'remove'>): void {
  const { giftNotes, printAddresses, printOrders } = tables
  const unposted = inArray(printOrders.status, ['proof', 'sending'])

  registerAccountContributor({
    key: 'print',
    async countForDeletion(db, userId) {
      const [row] = await db
        .select({ total: count() })
        .from(printAddresses)
        .where(eq(printAddresses.userId, userId))
      return row?.total ?? 0
    },
    async beforeDeletion(db, userId) {
      const rows = await db
        .select({ key: printOrders.proofKey })
        .from(printOrders)
        .where(and(eq(printOrders.userId, userId), unposted))
      const notes = await db
        .select({ key: giftNotes.proofKey })
        .from(giftNotes)
        .where(and(eq(giftNotes.giverId, userId), isNotNull(giftNotes.proofKey)))
      const keys = [...rows, ...notes].flatMap((row) => (row.key ? [row.key] : []))
      if (keys.length === 0) return
      try {
        await store.remove(keys)
      } catch (error) {
        console.error(JSON.stringify({ kind: 'print_delete_proofs_failed', error: String(error) }))
      }
    },
    deletionStatements: (db, userId) => [
      ...giftNotesOfDeleted(db, userId),
      db.delete(printOrders).where(and(eq(printOrders.userId, userId), unposted)),
      db
        .update(printOrders)
        .set({ userId: null, householdId: null })
        .where(eq(printOrders.userId, userId)),
      db.update(printOrders).set({ recipientId: null }).where(eq(printOrders.recipientId, userId)),
      db.delete(printAddresses).where(eq(printAddresses.userId, userId)),
      // One they typed for someone else stays, without their id, and without
      // counting as saved again.
      db
        .update(printAddresses)
        .set({ typedBy: TYPED_BY_GONE, updatedAt: sql`${printAddresses.updatedAt}` })
        .where(eq(printAddresses.typedBy, userId)),
    ],
    async exportSection(db, userId) {
      const addresses = await db
        .select()
        .from(printAddresses)
        .where(eq(printAddresses.userId, userId))
      const orders = await db.select().from(printOrders).where(eq(printOrders.userId, userId))
      const notes = await db.select().from(giftNotes).where(eq(giftNotes.giverId, userId))
      return {
        addresses: addresses.map((row) => ({
          kind: row.kind,
          familyId: row.familyId,
          name: row.name,
          line1: row.line1,
          line2: row.line2,
          city: row.city,
          state: row.state,
          zip: row.zip,
        })),
        gazettes: orders
          .filter((row) => row.status !== 'proof' && row.status !== 'sending')
          .map((row) => ({
            familyId: row.familyId,
            issue: row.issueId,
            status: row.status,
            pages: row.pageCount,
            sentAt: row.sentAt?.toISOString() ?? null,
          })),
        giftNotes: notes.map((row) => ({
          familyId: row.familyId,
          status: row.status,
          greeting: row.greeting,
          words: row.words,
          signed: row.signed,
          arriveBy: row.arriveBy,
          sentAt: row.sentAt?.toISOString() ?? null,
        })),
      }
    },
  })

  registerPurgeContributor({
    key: 'giftNotes',
    run: (db, options) => purgeGiftNotes(db, store, options),
  })
  registerPurgeContributor({ key: 'printOrphanAddresses', run: purgeOrphanAddresses })
  registerPurgeContributor({
    key: 'printPurged',
    async run(db, options) {
      const now = options.now ?? Date.now()
      const limit = Math.min(options.limit ?? PRINT_PURGE_BATCH, PRINT_PURGE_BATCH)
      const proofs = await db
        .select({ id: printOrders.id, key: printOrders.proofKey })
        .from(printOrders)
        .where(
          and(unposted, lt(printOrders.updatedAt, new Date(now - PRINT_PROOF_HOURS * 3_600_000))),
        )
        .limit(limit)
      if (proofs.length) {
        await store.remove(proofs.map((row) => row.key).filter((key) => !!key) as string[])
        await db.delete(printOrders).where(
          inArray(
            printOrders.id,
            proofs.map((row) => row.id),
          ),
        )
      }

      const cutoff = new Date(now - PRINT_ADDRESS_DAYS * DAY)
      const old = await db
        .select({ id: printAddresses.id })
        .from(printAddresses)
        .where(
          and(
            // Last saved and last posted with, both before the cutoff.
            lt(printAddresses.updatedAt, cutoff),
            or(isNull(printAddresses.usedAt), lt(printAddresses.usedAt, cutoff)),
            notInArray(printAddresses.userId, gazetteRecipientsKept(db)),
          ),
        )
        .limit(limit)
      if (old.length) {
        await db.delete(printAddresses).where(
          inArray(
            printAddresses.id,
            old.map((row) => row.id),
          ),
        )
      }
      return {
        count: proofs.length + old.length,
        truncated: proofs.length === limit || old.length === limit,
      }
    },
  })
}
