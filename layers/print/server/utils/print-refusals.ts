// Addresses whose people have asked us not to post to them. Someone who is
// frightened or angry about what came through their door writes to support, and
// from then on nothing is posted there, whoever sends it and from whichever
// family. Only the code made from the address is kept.

import { eq } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { ExtensionDb } from '#server/utils/extensions'

import type { PostalAddress } from '../../shared/utils/print-types'
import { placeKey } from './print-addresses'

const { postRefusals } = tables

export async function mayPostTo(db: ExtensionDb, address: PostalAddress): Promise<boolean> {
  const [refused] = await db
    .select({ key: postRefusals.addressKey })
    .from(postRefusals)
    .where(eq(postRefusals.addressKey, await placeKey(address)))
  return !refused
}

export async function refusePostTo(db: ExtensionDb, address: PostalAddress): Promise<void> {
  await db
    .insert(postRefusals)
    .values({ addressKey: await placeKey(address) })
    .onConflictDoNothing()
}
