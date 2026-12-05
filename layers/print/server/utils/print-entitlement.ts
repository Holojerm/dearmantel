// How many households a family may post one month's gazette to. Zero means
// this person may not post at all.
//
// It is the households the family pays for: the gazette by post is sold per
// household, a first one and then each further one, and the room counts the
// running subscriptions (layers/room/server/utils/room-gazette-post.ts). Any
// member of a paying family may post, not only whoever pays. The app's admins
// and a short list of account emails kept in a Worker secret
// (NUXT_PRINT_ALLOW_EMAILS, so the list is in no repository) may post without
// a subscription, to a fixed number of households.

import { eq } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { familyGazetteHouseholds } from '#layers/room/server/utils/room-gazette-post'
import type { ExtensionDb } from '#server/utils/extensions'

export const parseAllowList = (raw: string) =>
  raw
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean)

/** For those who may post without paying. */
export const PRINT_HOUSEHOLDS_OPEN = 12

export async function gazetteHouseholdsAllowed(
  db: ExtensionDb,
  user: { id: string; email?: string | null },
  familyId: string,
  allowEmails: string[],
): Promise<number> {
  if (user.email && allowEmails.includes(user.email.toLowerCase())) return PRINT_HOUSEHOLDS_OPEN
  const [row] = await db
    .select({ role: tables.users.role })
    .from(tables.users)
    .where(eq(tables.users.id, user.id))
  if (row?.role === 'admin') return PRINT_HOUSEHOLDS_OPEN
  return familyGazetteHouseholds(db, familyId)
}
