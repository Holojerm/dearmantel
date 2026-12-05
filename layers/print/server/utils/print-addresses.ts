// Each person's one postal address (owner, 2026-12-05). It is where a gazette
// paid for them is posted, and the return address on a gazette they post.
// The person may type it, or someone in their family who pays for their
// gazette may, but only while they have none: once saved it is theirs, and
// only they see it whole or change it. Everyone else is told their state,
// and the printer gets it to post. Each is checked with the printer before it
// is saved, and stored the way the post office spells it.

import { and, eq, inArray } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { ExtensionDb } from '#server/utils/extensions'

import type { PostalAddress, SavedAddress } from '../../shared/utils/print-types'
import type { PrintAddressRow } from '../db/schema'
import type { AddressCheck, PrintProvider } from './print-provider'

export const addressView = (row: PrintAddressRow): SavedAddress => ({
  id: row.id,
  name: row.name,
  line1: row.line1,
  line2: row.line2,
  city: row.city,
  state: row.state,
  zip: row.zip,
})

// The rows that are a person's address. Old `household` rows are not.
const personal = eq(tables.printAddresses.kind, 'return')

/** Stands for one postal address within one family, without holding it. */
export async function addressKey(familyId: string, address: PostalAddress): Promise<string> {
  const text = [familyId, address.line1, address.line2 ?? '', address.zip.slice(0, 5)]
    .map((part) => part.toLowerCase().replace(/\s+/g, ' ').trim())
    .join('|')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** A person's own address. Only for them, and for the printer. */
export async function findAddress(db: ExtensionDb, userId: string) {
  const { printAddresses } = tables
  const [row] = await db
    .select()
    .from(printAddresses)
    .where(and(eq(printAddresses.userId, userId), personal))
  return row ?? null
}

/** The state each person's address is in, for those who have one: all anyone else is told. */
export async function addressStates(
  db: ExtensionDb,
  userIds: string[],
): Promise<Map<string, string>> {
  if (!userIds.length) return new Map()
  const { printAddresses } = tables
  const rows = await db
    .select({ userId: printAddresses.userId, state: printAddresses.state })
    .from(printAddresses)
    .where(and(inArray(printAddresses.userId, userIds), personal))
  return new Map(rows.map((row) => [row.userId, row.state]))
}

/** Why an address was not saved. */
export type AddressRefusal = { status: Exclude<AddressCheck['status'], 'deliverable'> | 'has-one' }
export type SaveAddressResult = { status: 'saved'; address: SavedAddress } | AddressRefusal

/** A person saves their own address; saving another replaces it. */
export async function saveOwnAddress(
  db: ExtensionDb,
  provider: PrintProvider,
  userId: string,
  input: PostalAddress,
): Promise<SaveAddressResult> {
  const { printAddresses } = tables
  const check = await provider.verifyAddress(input)
  if (check.status !== 'deliverable') return { status: check.status }
  const current = await findAddress(db, userId)
  const [row] = current
    ? await db
        .update(printAddresses)
        .set(check.address)
        .where(eq(printAddresses.id, current.id))
        .returning()
    : await db
        .insert(printAddresses)
        .values({ userId, kind: 'return', ...check.address })
        .returning()
  return { status: 'saved', address: addressView(row!) }
}

/**
 * Someone in the family saves an address for a member who has none, to pay
 * for their gazette. It becomes the member's own. The one who typed it is
 * answered with the state alone, so a later change by the member never
 * reaches them, and `has-one` when the member has an address already: that
 * one stands, and is not shown.
 */
export async function saveAddressFor(
  db: ExtensionDb,
  provider: PrintProvider,
  memberId: string,
  input: PostalAddress,
): Promise<{ status: 'saved'; state: string } | AddressRefusal> {
  if (await findAddress(db, memberId)) return { status: 'has-one' }
  const check = await provider.verifyAddress(input)
  if (check.status !== 'deliverable') return { status: check.status }
  // The unique index decides a race with the member, or another payer.
  const inserted = await db
    .insert(tables.printAddresses)
    .values({ userId: memberId, kind: 'return', ...check.address })
    .onConflictDoNothing()
    .returning({ state: tables.printAddresses.state })
  return inserted[0] ? { status: 'saved', state: inserted[0].state } : { status: 'has-one' }
}

/** Removes the person's own address. What was posted to it stays posted. */
export async function removeAddress(db: ExtensionDb, userId: string, id: string): Promise<boolean> {
  const { printAddresses } = tables
  const removed = await db
    .delete(printAddresses)
    .where(and(eq(printAddresses.id, id), eq(printAddresses.userId, userId)))
    .returning({ id: printAddresses.id })
  return removed.length > 0
}
