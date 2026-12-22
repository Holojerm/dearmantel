// Addresses whose people have asked us not to post to them. Someone who is
// frightened or angry about what came through their door writes to support, and
// from then on nothing is posted there, whoever sends it and from whichever
// family. Only the code made from the address is kept.

import { eq, inArray } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { ExtensionDb } from '#server/utils/extensions'

import type { PostalAddress } from '../../shared/utils/print-types'
import { placeKey } from './print-addresses'
import type { PrintProvider } from './print-provider'

const { postRefusals } = tables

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
 */
async function keysOf(address: PostalAddress, checker: Checker): Promise<string[]> {
  const check = await checker.verifyAddress(address)
  const spellings = check.status === 'deliverable' ? [address, check.address] : [address]
  return [...new Set(await Promise.all(spellings.map(placeKey)))]
}

export async function refusePostTo(
  db: ExtensionDb,
  checker: Checker,
  address: PostalAddress,
): Promise<void> {
  await db
    .insert(postRefusals)
    .values((await keysOf(address, checker)).map((addressKey) => ({ addressKey })))
    .onConflictDoNothing()
}

/** Takes it back: they changed their mind, or the wrong address was typed. */
export async function allowPostTo(
  db: ExtensionDb,
  checker: Checker,
  address: PostalAddress,
): Promise<void> {
  const keys = await keysOf(address, checker)
  await db.delete(postRefusals).where(inArray(postRefusals.addressKey, keys))
}
