// Addresses whose people have asked us not to post to them. Someone who is
// frightened or angry about what came through their door writes to support, and
// from then on nothing is posted there, whoever sends it and from whichever
// family. Only the code made from the address is kept.

import { and, eq, inArray, like } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { gazetteRecipientsKept } from '#layers/room/server/utils/room-gazette-post'
import type { ExtensionDb } from '#server/utils/extensions'

import type { PostalAddress } from '../../shared/utils/print-types'
import { placeKey } from './print-addresses'
import type { PrintProvider } from './print-provider'

const { postRefusals, printAddresses } = tables

export async function mayPostTo(db: ExtensionDb, address: PostalAddress): Promise<boolean> {
  const [refused] = await db
    .select({ key: postRefusals.addressKey })
    .from(postRefusals)
    .where(eq(postRefusals.addressKey, await placeKey(address)))
  return !refused
}

type Checker = Pick<PrintProvider, 'verifyAddress'>

/**
 * An address as it was written to us, and as the post office spells it, which
 * is how an address on file is kept: "North Burling Street" is "N Burling St".
 * `found` is false when the post office does not know it as it was written.
 */
async function keysOf(address: PostalAddress, checker: Checker) {
  const check = await checker.verifyAddress(address)
  const found = check.status === 'deliverable'
  const spellings = found ? [address, check.address] : [address]
  return { found, keys: [...new Set(await Promise.all(spellings.map(placeKey)))] }
}

export interface RefusedPost {
  /** False: only the spelling that was typed is refused, and it may not be how ours is kept. */
  found: boolean
  /** Gazettes somebody is paying to have posted there, which now never will be. */
  paidFor: number
}

export async function refusePostTo(
  db: ExtensionDb,
  checker: Checker,
  address: PostalAddress,
): Promise<RefusedPost> {
  const { found, keys } = await keysOf(address, checker)
  await db
    .insert(postRefusals)
    .values(keys.map((addressKey) => ({ addressKey })))
    .onConflictDoNothing()
  // The code cannot be asked of the addresses on file, so those with the
  // same zip code are read and compared.
  const near = await db
    .select()
    .from(printAddresses)
    .where(
      and(
        like(printAddresses.zip, `${address.zip.slice(0, 5)}%`),
        inArray(printAddresses.userId, gazetteRecipientsKept(db)),
      ),
    )
  const there = await Promise.all(near.map(async (row) => keys.includes(await placeKey(row))))
  return { found, paidFor: there.filter(Boolean).length }
}

/** Takes it back: they changed their mind, or the wrong address was typed. */
export async function allowPostTo(
  db: ExtensionDb,
  checker: Checker,
  address: PostalAddress,
): Promise<RefusedPost> {
  const { found, keys } = await keysOf(address, checker)
  await db.delete(postRefusals).where(inArray(postRefusals.addressKey, keys))
  return { found, paidFor: 0 }
}
