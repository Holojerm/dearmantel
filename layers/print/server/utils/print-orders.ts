// A gazette after its proof: handed to the printer once, followed until it is
// in the post, and stopped if the person changes their mind in time. It goes
// to the member's address as it is at the hand-off, so one they changed since
// the proof is the one used. The same issue goes to the same address once: the unique index on `address_key`
// decides it here, and the provider's idempotency key decides it there.

import { and, desc, eq, inArray, isNotNull, lt, ne, or, sql } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { ExtensionDb } from '#server/utils/extensions'

import { gazetteMayBePosted } from '../../shared/utils/gazette-postable'
import type { PrintOrderView } from '../../shared/utils/print-types'
import type { PrintOrderRow } from '../db/schema'
import type { PrintStore } from './gazette-proof'
import { gazetteSheetsAt, holdSheets, releaseSheets } from './gazette-sheets'
import { addressKey, findAddress } from './print-addresses'
import { PrintProviderError, type PrintJobState, type PrintProvider } from './print-provider'
import { mayPostTo } from './print-refusals'

/** A hand-off that has not finished after this long may be tried again. */
const SENDING_STALE_MS = 2 * 60 * 1000
const CHECK_EVERY_MS = 60 * 60 * 1000

const iso = (at: Date | null) => at?.toISOString() ?? null

const mine = (userId: string, familyId: string) =>
  and(eq(tables.printOrders.userId, userId), eq(tables.printOrders.familyId, familyId))

/** What this person has posted of one issue, newest first. Proofs are not listed. */
export async function listOrders(
  db: ExtensionDb,
  userId: string,
  familyId: string,
  issueId: string,
  /** The names the members of the family chose, by account. */
  names: Map<string, string> = new Map(),
): Promise<PrintOrderView[]> {
  const { printOrders } = tables
  const rows = await db
    .select()
    .from(printOrders)
    .where(
      and(
        mine(userId, familyId),
        eq(printOrders.issueId, issueId),
        ne(printOrders.status, 'proof'),
      ),
    )
    .orderBy(desc(printOrders.createdAt), desc(printOrders.id))
  return rows.map((order) => ({
    id: order.id,
    status: order.status,
    live: order.live,
    pageCount: order.pageCount,
    recipientId: order.recipientId,
    recipientName: (order.recipientId && names.get(order.recipientId)) || null,
    sentAt: iso(order.sentAt),
    stoppableUntil: iso(order.stoppableUntil),
    expectedOn: order.expectedOn,
    postedAt: iso(order.postedAt),
  }))
}

/**
 * Households this issue has gone to for the whole family, whoever posted it.
 * A copy holds its place from the hand-off until it is stopped.
 */
export async function householdsPosted(
  db: ExtensionDb,
  familyId: string,
  issueId: string,
  exceptOrderId = '',
): Promise<number> {
  const { printOrders } = tables
  return db.$count(
    printOrders,
    and(
      eq(printOrders.familyId, familyId),
      eq(printOrders.issueId, issueId),
      isNotNull(printOrders.addressKey),
      ne(printOrders.id, exceptOrderId),
    ),
  )
}

/**
 * The members this issue has gone to, whoever posted it, so nobody is offered
 * a second copy for them. Who posted it is not said.
 */
export async function recipientsPosted(
  db: ExtensionDb,
  familyId: string,
  issueId: string,
): Promise<string[]> {
  const { printOrders } = tables
  const rows = await db
    .selectDistinct({ recipientId: printOrders.recipientId })
    .from(printOrders)
    .where(
      and(
        eq(printOrders.familyId, familyId),
        eq(printOrders.issueId, issueId),
        isNotNull(printOrders.addressKey),
        isNotNull(printOrders.recipientId),
      ),
    )
  return rows.map((row) => row.recipientId!)
}

export async function findOrder(db: ExtensionDb, userId: string, familyId: string, id: string) {
  const { printOrders } = tables
  const [row] = await db
    .select()
    .from(printOrders)
    .where(and(mine(userId, familyId), eq(printOrders.id, id)))
  return row ?? null
}

const stateColumns = (state: PrintJobState, now: Date) => ({
  status: state.status,
  stoppableUntil: state.stoppableUntil,
  expectedOn: state.expectedOn,
  postedAt: state.postedAt,
  checkedAt: now,
  // A stopped copy frees the address: the issue may be posted there again.
  ...(state.status === 'stopped' ? { addressKey: null } : {}),
})

export type PostResult =
  | { status: 'posted' }
  | {
      status:
        | 'gone'
        | 'too-old'
        | 'not-recipient'
        | 'no-address'
        | 'refused'
        | 'changed'
        | 'already'
        | 'in-hand'
        | 'limit'
    }
  | { status: 'failed'; retry: boolean }

export async function postProof(
  db: ExtensionDb,
  deps: {
    provider: PrintProvider
    store: PrintStore
    limit: number
    /** The members it may be posted to now (print-recipients.ts). */
    recipients: string[]
  },
  userId: string,
  familyId: string,
  orderId: string,
  now: Date,
): Promise<PostResult> {
  const { printAddresses, printOrders } = tables
  const order = await findOrder(db, userId, familyId, orderId)
  if (!order || !['proof', 'sending'].includes(order.status) || !order.proofKey) {
    return { status: 'gone' }
  }
  // A proof of last month's made on the last day of this one is too old the next day.
  if (!gazetteMayBePosted(order.issueId, now)) return { status: 'too-old' }
  if (!order.recipientId || !deps.recipients.includes(order.recipientId)) {
    return { status: 'not-recipient' }
  }
  const to = await findAddress(db, order.recipientId)
  const from = await findAddress(db, userId)
  if (!to || !from) return { status: 'no-address' }
  if (!(await mayPostTo(db, to))) return { status: 'refused' }
  const pdf = await deps.store.get(order.proofKey)
  if (!pdf) return { status: 'gone' }
  const refs = order.sheets ?? []
  const asks = await gazetteSheetsAt(
    db,
    { familyId, issueId: order.issueId },
    { address: to, recipientId: order.recipientId, posterId: userId },
  )
  if (asks.map((sheet) => sheet.ref).join() !== refs.join()) return { status: 'changed' }

  if ((await householdsPosted(db, familyId, order.issueId, order.id)) >= deps.limit) {
    return { status: 'limit' }
  }

  // Claim it. A second press finds nothing to claim; a second household row
  // for the same address meets the unique index; and the count is asked again
  // inside the statement, so two posts at once cannot both take the last place.
  const key = await addressKey(familyId, to)
  const others = sql<number>`(select count(*) from print_orders as other where other.family_id = ${familyId} and other.issue_id = ${order.issueId} and other.address_key is not null and other.id <> ${order.id})`
  let claimed: PrintOrderRow[]
  try {
    claimed = await db
      .update(printOrders)
      .set({ status: 'sending', addressKey: key })
      .where(
        and(
          eq(printOrders.id, order.id),
          sql`${others} < ${deps.limit}`,
          or(
            eq(printOrders.status, 'proof'),
            and(
              eq(printOrders.status, 'sending'),
              lt(printOrders.updatedAt, new Date(now.getTime() - SENDING_STALE_MS)),
            ),
          ),
        ),
      )
      .returning()
  } catch (error) {
    if (String((error as Error)?.cause ?? error).includes('UNIQUE')) return { status: 'already' }
    throw error
  }
  if (claimed.length === 0) return { status: 'in-hand' }
  const unclaim = () =>
    db
      .update(printOrders)
      .set({ status: 'proof', addressKey: null })
      .where(eq(printOrders.id, order.id))
  if (!(await holdSheets(db, order.issueId, refs))) {
    await unclaim()
    return { status: 'changed' }
  }

  // The key names the issue and the address, so a hand-off that is tried again
  // is not made twice. A copy stopped earlier must not answer for this one, so
  // each stop of the issue starts a new key.
  const stops = await db.$count(
    printOrders,
    and(
      eq(printOrders.familyId, familyId),
      eq(printOrders.issueId, order.issueId),
      eq(printOrders.status, 'stopped'),
    ),
  )
  let state: PrintJobState
  try {
    state = await deps.provider.createOrder({
      to,
      from,
      pdf,
      idempotencyKey: `gazette-${order.issueId}-${key}-${stops}`,
      description: `Gazette ${order.issueId}`,
    })
  } catch (error) {
    // Back to a proof, to be tried again under the same key.
    await unclaim()
    // With no answer it may be with the printer, sheets and all: they stay that month's.
    if (error instanceof PrintProviderError && !error.retry) {
      await releaseSheets(db, order.issueId, refs)
    }
    if (!(error instanceof PrintProviderError)) throw error
    console.error(JSON.stringify({ kind: 'print_order_refused', code: error.code }))
    return { status: 'failed', retry: error.retry }
  }

  await db.batch([
    db
      .update(printOrders)
      .set({
        ...stateColumns(state, now),
        providerId: state.id,
        live: deps.provider.mode === 'live',
        sentAt: now,
        proofKey: null,
      })
      .where(eq(printOrders.id, order.id)),
    db
      .update(printAddresses)
      .set({ usedAt: now })
      .where(inArray(printAddresses.id, [to.id, from.id])),
  ])
  await deps.store.remove([order.proofKey])
  return { status: 'posted' }
}

/** Asks the printer where each copy still being printed has got to, at most hourly. */
export async function refreshOrders(
  db: ExtensionDb,
  provider: PrintProvider,
  userId: string,
  familyId: string,
  issueId: string,
  now: Date,
): Promise<void> {
  const { printOrders } = tables
  const rows = await db
    .select()
    .from(printOrders)
    .where(
      and(
        mine(userId, familyId),
        eq(printOrders.issueId, issueId),
        eq(printOrders.status, 'printing'),
      ),
    )
  for (const row of rows) {
    const due = !row.checkedAt || now.getTime() - row.checkedAt.getTime() > CHECK_EVERY_MS
    const windowShut = row.stoppableUntil && row.stoppableUntil <= now
    if (!row.providerId || !(due || windowShut)) continue
    try {
      const state = await provider.getOrder(row.providerId)
      await db.update(printOrders).set(stateColumns(state, now)).where(eq(printOrders.id, row.id))
      // Stopped at the printer's own end: what its sheets asked was never asked.
      if (state.status === 'stopped') await releaseSheets(db, row.issueId, row.sheets ?? [])
    } catch (error) {
      // The page still shows what was last known.
      if (!(error instanceof PrintProviderError)) throw error
    }
  }
}

/** Stops a copy the printer has not started. False when it is too late. */
export async function stopOrder(
  db: ExtensionDb,
  provider: PrintProvider,
  userId: string,
  familyId: string,
  orderId: string,
  now: Date,
): Promise<'stopped' | 'too-late' | 'gone'> {
  const { printOrders } = tables
  const order = await findOrder(db, userId, familyId, orderId)
  if (!order || order.status !== 'printing' || !order.providerId) return 'gone'
  const stopped = await provider.cancelOrder(order.providerId)
  await db
    .update(printOrders)
    .set(
      stopped
        ? { status: 'stopped', addressKey: null, stoppableUntil: null, checkedAt: now }
        : { stoppableUntil: null, checkedAt: now },
    )
    .where(eq(printOrders.id, order.id))
  if (stopped) await releaseSheets(db, order.issueId, order.sheets ?? [])
  return stopped ? 'stopped' : 'too-late'
}
