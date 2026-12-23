// Sheets another layer adds to the end of a copy, for the people who live where
// it goes. Print knows who shares an address and nothing of what a sheet says;
// the layer that registers knows what it says and is told no address.
//
// What is on a sheet can change between the proof and the post, and then the
// paper would say one thing and the product another. So a proof keeps a `ref`
// for each of its sheets, and only a copy whose sheets are still the same is posted.

import type { ExtensionDb } from '#server/utils/extensions'

import type { PostalAddress } from '../../shared/utils/print-types'
import { livingAt } from './print-addresses'

/** One leaf, front and back. */
export interface GazetteSheet {
  /** Changes when anything on the sheet does. */
  ref: string
  /** Whose it is, for the person posting. */
  name: string
  css: string
  /** The two pages, as HTML with every written word escaped. */
  pages: [front: string, back: string]
}

export interface GazetteSheetSource {
  /** Who has a sheet, whichever address they are at. Only people still in the family. */
  people(db: ExtensionDb, familyId: string): Promise<string[]>
  sheets(
    db: ExtensionDb,
    issue: { familyId: string; issueId: string },
    people: string[],
  ): Promise<GazetteSheet[]>
  /** About to be printed: from here on it is that month's. False when it cannot be. */
  hold(db: ExtensionDb, issueId: string, refs: string[]): Promise<boolean>
  /** It was not printed after all. */
  release(db: ExtensionDb, issueId: string, refs: string[]): Promise<void>
}

let source: GazetteSheetSource | null = null
export function registerGazetteSheets(next: GazetteSheetSource): void {
  source = next
}
export function clearGazetteSheetsForTest(): void {
  source = null
}

/**
 * The sheets for one copy: of whoever it is posted to, and of anyone else at
 * that address the poster already knows to live there, since they typed it, or
 * it is their own. Without that, adding somebody by name at a guessed address
 * would say in the proof who in the family lives there.
 */
export async function gazetteSheetsAt(
  db: ExtensionDb,
  issue: { familyId: string; issueId: string },
  copy: { address: PostalAddress; recipientId: string; posterId: string },
): Promise<GazetteSheet[]> {
  if (!source) return []
  const people = await livingAt(
    db,
    issue.familyId,
    copy.address,
    await source.people(db, issue.familyId),
    ({ userId, typedBy }) =>
      userId === copy.recipientId || userId === copy.posterId || typedBy === copy.posterId,
  )
  return people.length ? source.sheets(db, issue, people) : []
}

export const holdSheets = async (db: ExtensionDb, issueId: string, refs: string[]) =>
  refs.length === 0 || (source ? source.hold(db, issueId, refs) : false)

export const releaseSheets = async (db: ExtensionDb, issueId: string, refs: string[]) => {
  if (refs.length) await source?.release(db, issueId, refs)
}
