// Each person's one postal address (owner, 2026-12-05). It is where a gazette
// paid for them is posted, and the return address on a gazette they post.
// The person may type it, or someone in their family may, to pay for their
// gazette, while they have none.
//
// "The payer should be able to set the address until the member saves their
// own" (owner, 2026-12-19). So `typed_by` names who typed it until the person
// saves one themself. While it is set, whoever pays for that person's gazette
// may replace the address, and sees it whole if they are the one who typed
// it. Someone who posts without paying (print-entitlement.ts) pays for nobody,
// so the one they typed is theirs to see and correct on the same terms. Once
// it is null only the person sees the address or changes it. Everyone
// else is told the state, and the printer gets it to post. Each is checked with
// the printer before it is saved, and stored the way the post office spells it.

import { and, eq, inArray, isNotNull } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { TypedGazetteAddress } from '#layers/room/shared/utils/room-gazette-post'
import { findPostPerson } from '#layers/room/server/utils/room-post-people'
import { gazetteRecipients } from '#layers/room/server/utils/room-gazette-post'
import type { ExtensionDb } from '#server/utils/extensions'

import type { PostalAddress, SavedAddress } from '../../shared/utils/print-types'
import type { PrintAddressRow } from '../db/schema'
import type { AddressCheck, PrintProvider } from './print-provider'
import { mayPostTo } from './print-refusals'

export const addressView = (row: PrintAddressRow): SavedAddress => ({
  id: row.id,
  name: row.name,
  line1: row.line1,
  line2: row.line2,
  city: row.city,
  state: row.state,
  zip: row.zip,
  typedForThem: row.typedBy !== null,
})

/** Stands in `typed_by` for someone who has deleted their account. */
export const TYPED_BY_GONE = 'gone'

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

/** Stands for one postal address in every family, for limits that hold across them. */
export const placeKey = (address: PostalAddress): Promise<string> => addressKey('', address)

/** Which of these people live at this address, in the order given. */
export async function livingAt(
  db: ExtensionDb,
  familyId: string,
  address: PostalAddress,
  people: string[],
  only: (row: { userId: string; typedBy: string | null }) => boolean = () => true,
): Promise<string[]> {
  if (!people.length) return []
  const { printAddresses } = tables
  const rows = await db
    .select()
    .from(printAddresses)
    .where(and(inArray(printAddresses.userId, people), personal))
  const key = await addressKey(familyId, address)
  const here = new Set<string>()
  for (const row of rows) {
    if (only(row) && (await addressKey(familyId, row)) === key) here.add(row.userId)
  }
  return people.filter((id) => here.has(id))
}

/** True when one of these other people has the same address as this one. */
export async function addressShared(
  db: ExtensionDb,
  familyId: string,
  userId: string,
  others: string[],
): Promise<boolean> {
  const address = await findAddress(db, userId)
  const rest = others.filter((id) => id !== userId)
  if (!address || !rest.length) return false
  return (await livingAt(db, familyId, address, rest)).length > 0
}

/** A person's address. For them and the printer; a payer's view is `typedAddresses`. */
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
export type AddressRefusal = {
  status: Exclude<AddressCheck['status'], 'deliverable'> | 'has-one' | 'refused'
}
export type SaveAddressResult = { status: 'saved'; address: SavedAddress } | AddressRefusal

/** A person saves their own address, replacing any there is. It is theirs alone from then on. */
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
        .set({ ...check.address, typedBy: null })
        .where(eq(printAddresses.id, current.id))
        .returning()
    : await db
        .insert(printAddresses)
        .values({ userId, kind: 'return', ...check.address })
        .returning()
  return { status: 'saved', address: addressView(row!) }
}

/** Someone in a family, as the payer of a member's gazette or about to be. */
export interface AddressPayer {
  familyId: string
  userId: string
  /** They post without paying: they may correct an address they typed. */
  open?: boolean
}

/**
 * Someone in the family saves the address of a member who has none, to pay
 * for their gazette or to post one without paying, or replaces one the member
 * has not saved themself: while paying for it, or, posting without paying, if
 * they typed it. For someone with no account they may also correct what they
 * typed until anyone pays. They are answered with the state, and `has-one` when
 * the address there is not theirs to set: it stands, and is not shown.
 */
export async function saveAddressFor(
  db: ExtensionDb,
  provider: PrintProvider,
  payer: AddressPayer,
  memberId: string,
  input: PostalAddress,
): Promise<{ status: 'saved'; state: string } | AddressRefusal> {
  const { printAddresses } = tables
  const current = await findAddress(db, memberId)
  const typedIt = !!current && current.typedBy === payer.userId
  // Someone with no account cannot correct it themself, so until anyone pays
  // whoever typed it may: a mistake seen before paying can be put right.
  const unpaid = async () =>
    !!(await findPostPerson(db, payer.familyId, memberId)) &&
    !(await gazetteRecipients(db, payer.familyId)).includes(memberId)
  const theirs = typedIt && (!!payer.open || (await unpaid()))
  if (current && !theirs) {
    const paidFor = await gazetteRecipients(db, payer.familyId, payer.userId)
    if (!current.typedBy || !paidFor.includes(memberId)) return { status: 'has-one' }
  }
  const check = await provider.verifyAddress(input)
  if (check.status !== 'deliverable') return { status: check.status }
  // Someone there asked us not to post to them. Said before anyone pays.
  if (!(await mayPostTo(db, check.address))) return { status: 'refused' }
  const values = { ...check.address, typedBy: payer.userId }
  // The member may have saved their own while the printer was asked: the
  // `typed_by` condition, or the unique index, leaves theirs alone.
  const [row] = current
    ? await db
        .update(printAddresses)
        .set(values)
        .where(
          and(
            eq(printAddresses.id, current.id),
            theirs ? eq(printAddresses.typedBy, payer.userId) : isNotNull(printAddresses.typedBy),
          ),
        )
        .returning({ state: printAddresses.state })
    : await db
        .insert(printAddresses)
        .values({ userId: memberId, kind: 'return', ...values })
        .onConflictDoNothing()
        .returning({ state: printAddresses.state })
  return row ? { status: 'saved', state: row.state } : { status: 'has-one' }
}

/**
 * The addresses a payer may still set, by member: those of the members they
 * pay for in this family who have not saved one themself. Each comes whole if
 * this payer typed it, and as null if someone who paid before them did.
 */
export async function typedAddresses(
  db: ExtensionDb,
  payer: AddressPayer,
): Promise<Map<string, TypedGazetteAddress>> {
  const paidFor = await gazetteRecipients(db, payer.familyId, payer.userId)
  if (!paidFor.length) return new Map()
  const { printAddresses } = tables
  const rows = await db
    .select()
    .from(printAddresses)
    .where(
      and(inArray(printAddresses.userId, paidFor), personal, isNotNull(printAddresses.typedBy)),
    )
  return new Map(
    rows.map((row) => [
      row.userId,
      { address: row.typedBy === payer.userId ? addressView(row) : null },
    ]),
  )
}

/**
 * For someone who posts without paying: the addresses they typed, by member,
 * of these members who have not saved one themself. The rest are not shown.
 */
export async function addressesTypedBy(
  db: ExtensionDb,
  typistId: string,
  memberIds: string[],
): Promise<Map<string, SavedAddress>> {
  if (!memberIds.length) return new Map()
  const { printAddresses } = tables
  const rows = await db
    .select()
    .from(printAddresses)
    .where(
      and(
        inArray(printAddresses.userId, memberIds),
        personal,
        eq(printAddresses.typedBy, typistId),
      ),
    )
  return new Map(rows.map((row) => [row.userId, addressView(row)]))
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
