// Where the room learns about people's postal addresses without holding them.
// Each person has one saved address, kept by layers/print, which registers
// here from its plugin. The room asks two things: the state each person's
// address is in, which anyone in the family may be told, and a person's own
// address, which only that person is shown. Nothing here hands one person
// another's address.

import type { GazetteAddress, GazetteRecipient } from '../../shared/utils/room-gazette-post'
import type { RoomDb } from './room-families'

export interface GazetteAddressBook {
  /** The US state of each person's address, for those who have one. */
  states(db: RoomDb, userIds: string[]): Promise<Map<string, string>>
  /** A person's own address, for that person's eyes only. */
  own(db: RoomDb, userId: string): Promise<GazetteAddress | null>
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
