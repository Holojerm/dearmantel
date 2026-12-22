// Where the room learns about people's postal addresses without holding them.
// Each person has one saved address, kept by layers/print, which registers
// here from its plugin. The room asks four things: whether two people share an
// address, answered yes or no; the state each person's
// address is in, which anyone in the family may be told; a person's own
// address, for that person; and the addresses a payer may still set, for that
// payer, until the member saves one themself (owner, 2026-12-19). Nothing else
// hands one person another's address.

import type {
  GazetteAddress,
  GazetteRecipient,
  TypedGazetteAddress,
} from '../../shared/utils/room-gazette-post'
import type { RoomDb } from './room-families'

export interface GazetteAddressBook {
  /** The US state of each person's address, for those who have one. */
  states(db: RoomDb, userIds: string[]): Promise<Map<string, string>>
  /** A person's own address, for that person's eyes only. */
  own(db: RoomDb, userId: string): Promise<GazetteAddress | null>
  /** The addresses a payer may still set in a family, by member. For that payer's eyes only. */
  typed(
    db: RoomDb,
    payer: { familyId: string; userId: string },
  ): Promise<Map<string, TypedGazetteAddress>>
  /** True when this person's address is also that of one of the others. */
  shared(db: RoomDb, familyId: string, userId: string, others: string[]): Promise<boolean>
  /** False when the people at this person's address asked for no more post. */
  mayPost(db: RoomDb, userId: string): Promise<boolean>
  /** True when `userId` typed this person's address, or it is their own: they know the street. */
  knownTo(db: RoomDb, personId: string, userId: string): Promise<boolean>
}

let book: GazetteAddressBook | null = null

export function registerGazetteAddressBook(next: GazetteAddressBook): void {
  book = next
}

/** With nothing registered, nobody has an address and nothing can be posted. */
export const gazetteAddressStates = (db: RoomDb, userIds: string[]) =>
  book && userIds.length ? book.states(db, userIds) : Promise.resolve(new Map<string, string>())

export const ownGazetteAddress = (db: RoomDb, userId: string) =>
  book ? book.own(db, userId) : Promise.resolve(null)

export const typedGazetteAddresses = (
  db: RoomDb,
  payer: { familyId: string; userId: string },
): Promise<Map<string, TypedGazetteAddress>> =>
  book ? book.typed(db, payer) : Promise.resolve(new Map())

/**
 * True when the gazette already goes to this person's address, for someone else
 * in the family. It says nothing of whose it is.
 */
export const gazetteAddressTaken = (
  db: RoomDb,
  familyId: string,
  userId: string,
  getting: string[],
): Promise<boolean> =>
  book && getting.length ? book.shared(db, familyId, userId, getting) : Promise.resolve(false)

/** With nothing registered there is no address, which is refused before this is asked. */
export const mayPostGazetteTo = (db: RoomDb, userId: string): Promise<boolean> =>
  book ? book.mayPost(db, userId) : Promise.resolve(false)

export const gazetteAddressKnownTo = (
  db: RoomDb,
  personId: string,
  userId: string,
): Promise<boolean> => (book ? book.knownTo(db, personId, userId) : Promise.resolve(false))

/** Who a household is for when that person has left the family or Dear Mantel. */
export const GAZETTE_LEFT = 'Someone no longer in the family'

/**
 * A household's member as anyone but that member sees them. Someone who has
 * left the family is not named, and their state is not told.
 */
export function gazetteRecipientOf(
  forUser: string | null,
  names: Map<string, string>,
  states: Map<string, string>,
): GazetteRecipient {
  const name = forUser ? names.get(forUser) : undefined
  if (!forUser || name === undefined) return { id: forUser, name: GAZETTE_LEFT, addressState: null }
  return { id: forUser, name, addressState: states.get(forUser) ?? null }
}
