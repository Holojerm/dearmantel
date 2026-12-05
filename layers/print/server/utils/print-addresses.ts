// The addresses a person keeps for posting: the households a gazette goes to
// and their own return address. Each is checked with the printer before it is
// saved, and stored the way the post office spells it. Only the person who
// typed an address is ever shown it.

import { and, asc, eq } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { ExtensionDb } from '#server/utils/extensions'

import type { PostalAddress, SavedAddress } from '../../shared/utils/print-types'
import type { PrintAddressRow } from '../db/schema'
import type { AddressCheck, PrintProvider } from './print-provider'

export const PRINT_HOUSEHOLDS_MAX = 12

export const addressView = (row: PrintAddressRow): SavedAddress => ({
  id: row.id,
  name: row.name,
  line1: row.line1,
  line2: row.line2,
  city: row.city,
  state: row.state,
  zip: row.zip,
})

/** Stands for one postal address within one family, without holding it. */
export async function addressKey(familyId: string, address: PostalAddress): Promise<string> {
  const text = [familyId, address.line1, address.line2 ?? '', address.zip.slice(0, 5)]
    .map((part) => part.toLowerCase().replace(/\s+/g, ' ').trim())
    .join('|')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function listHouseholds(db: ExtensionDb, userId: string, familyId: string) {
  const { printAddresses } = tables
  const rows = await db
    .select()
    .from(printAddresses)
    .where(
      and(
        eq(printAddresses.userId, userId),
        eq(printAddresses.kind, 'household'),
        eq(printAddresses.familyId, familyId),
      ),
    )
    .orderBy(asc(printAddresses.createdAt), asc(printAddresses.id))
  return rows.map(addressView)
}

export async function findReturnAddress(db: ExtensionDb, userId: string) {
  const { printAddresses } = tables
  const [row] = await db
    .select()
    .from(printAddresses)
    .where(and(eq(printAddresses.userId, userId), eq(printAddresses.kind, 'return')))
  return row ?? null
}

export async function findHousehold(db: ExtensionDb, userId: string, familyId: string, id: string) {
  const { printAddresses } = tables
  const [row] = await db
    .select()
    .from(printAddresses)
    .where(
      and(
        eq(printAddresses.id, id),
        eq(printAddresses.userId, userId),
        eq(printAddresses.kind, 'household'),
        eq(printAddresses.familyId, familyId),
      ),
    )
  return row ?? null
}

export type SaveAddressResult =
  | { status: 'saved'; address: SavedAddress }
  | { status: Exclude<AddressCheck['status'], 'deliverable'> | 'too-many' }

export async function saveHousehold(
  db: ExtensionDb,
  provider: PrintProvider,
  userId: string,
  familyId: string,
  input: PostalAddress,
): Promise<SaveAddressResult> {
  const existing = await listHouseholds(db, userId, familyId)
  if (existing.length >= PRINT_HOUSEHOLDS_MAX) return { status: 'too-many' }
  const check = await provider.verifyAddress(input)
  if (check.status !== 'deliverable') return { status: check.status }
  const [row] = await db
    .insert(tables.printAddresses)
    .values({ userId, familyId, kind: 'household', ...check.address })
    .returning()
  return { status: 'saved', address: addressView(row!) }
}

/** A person has one return address; saving another replaces it. */
export async function saveReturnAddress(
  db: ExtensionDb,
  provider: PrintProvider,
  userId: string,
  input: PostalAddress,
): Promise<SaveAddressResult> {
  const { printAddresses } = tables
  const check = await provider.verifyAddress(input)
  if (check.status !== 'deliverable') return { status: check.status }
  const current = await findReturnAddress(db, userId)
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

/** Removes one of the person's own addresses. What was posted to it stays posted. */
export async function removeAddress(db: ExtensionDb, userId: string, id: string): Promise<boolean> {
  const { printAddresses, printOrders } = tables
  const [row] = await db
    .select({ id: printAddresses.id })
    .from(printAddresses)
    .where(and(eq(printAddresses.id, id), eq(printAddresses.userId, userId)))
  if (!row) return false
  await db.batch([
    db.update(printOrders).set({ householdId: null }).where(eq(printOrders.householdId, id)),
    db.delete(printAddresses).where(eq(printAddresses.id, id)),
  ])
  return true
}
