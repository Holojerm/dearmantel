// Makes the proof of a gazette: the exact PDF that will be printed, kept
// until the person posts it or for a day. The row beside it names the issue
// and the member it goes to; the photos are only ever in the file.

import { and, eq, inArray, isNotNull, or } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { RoomIssue } from '#layers/room/shared/utils/room-issue'
import type { ExtensionDb } from '#server/utils/extensions'

import { gazetteByline, gazetteCaption, gazetteStops } from '../../shared/utils/gazette-copy'
import { layoutGazette } from '../../shared/utils/gazette-layout'
import { gazetteMayBePosted } from '../../shared/utils/gazette-postable'
import type { ProofRequest, ProofView } from '../../shared/utils/print-types'
import { gazetteHtml, type GazettePhoto } from './gazette-html'
import { gazetteSheetsAt } from './gazette-sheets'
import { pdfPageCount, toBase64 } from './pdf-renderer'
import { addressKey, findAddress } from './print-addresses'
import { householdsPosted } from './print-orders'

/** Object storage, as much of it as print needs. */
export interface PrintStore {
  get(key: string): Promise<Uint8Array | null>
  put(key: string, bytes: Uint8Array, contentType: string): Promise<void>
  remove(keys: string[]): Promise<void>
}

export interface ProofDeps {
  store: PrintStore
  render: (html: string) => Promise<Uint8Array>
  /** Where the room keeps a photo's full-size file, or null if it is gone. */
  photoKey: (photoId: string) => Promise<string | null>
  fonts: Record<string, string>
  site: string
  /** The name of the person posting, over the words they wrote for the household. */
  from?: string | null
}

/** Every photo in one PDF, before base64. Past this the render request is refused. */
export const PRINT_PHOTO_BYTES_MAX = 22 * 1024 * 1024

export const proofKey = (familyId: string, orderId: string) => `print/${familyId}/${orderId}.pdf`

export type ProofResult =
  | { status: 'made'; proof: ProofView }
  | {
      status:
        | 'too-old'
        | 'not-recipient'
        | 'no-address'
        | 'no-return-address'
        | 'already'
        | 'limit'
        | 'too-large'
        | 'empty'
    }

export async function makeProof(
  db: ExtensionDb,
  deps: ProofDeps,
  userId: string,
  issue: RoomIssue,
  request: ProofRequest,
  allowance: {
    /** How many households the family may post an issue to. */
    limit: number
    /** The members it may be posted to (print-recipients.ts). */
    recipients: string[]
  },
  now: Date,
): Promise<ProofResult> {
  const { printOrders } = tables
  const { limit } = allowance
  if (!gazetteMayBePosted(issue.id, now)) return { status: 'too-old' }
  const familyId = issue.family.id
  if (!allowance.recipients.includes(request.recipientId)) return { status: 'not-recipient' }
  // The member's own address as it is now; the poster is never shown it.
  const to = await findAddress(db, request.recipientId)
  if (!to) return { status: 'no-address' }
  if (!(await findAddress(db, userId))) return { status: 'no-return-address' }
  const key = await addressKey(familyId, to)
  const [taken] = await db
    .select({ id: printOrders.id })
    .from(printOrders)
    .where(
      and(
        eq(printOrders.familyId, familyId),
        eq(printOrders.issueId, issue.id),
        // One copy to an address, and one to a member who has moved since.
        or(
          eq(printOrders.addressKey, key),
          and(eq(printOrders.recipientId, request.recipientId), isNotNull(printOrders.addressKey)),
        ),
      ),
    )
  if (taken) return { status: 'already' }
  if ((await householdsPosted(db, familyId, issue.id)) >= limit) return { status: 'limit' }

  const month = issue.months[0]
  const inIssue = new Map((month?.photos ?? []).map((photo) => [photo.id, photo]))
  // A caption or day written for this copy prints in place of the album's,
  // and is in no record: only in the proof itself.
  const edit = (id: string) => request.edits[id]
  const chosen = [...new Set(request.photoIds)]
    .map((id) => inIssue.get(id))
    .filter((photo) => !!photo)
    .map((photo) => ({ ...photo, caption: gazetteCaption(photo, edit(photo.id)) }))
  const byId = new Map(chosen.map((photo) => [photo.id, photo]))
  const people = issue.places.map((person) => ({
    name: person.name,
    stops: gazetteStops(person.stops),
  }))
  if (chosen.length === 0 && people.length === 0) return { status: 'empty' }

  const plan = layoutGazette({
    photos: chosen,
    leadId: request.leadId,
    people: people.map((person) => person.stops),
    maxPages: request.maxPages,
    unchosen: (month?.total ?? 0) - chosen.length,
    greeting: request.greeting,
    afterword: request.afterword,
  })

  const photos = new Map<string, GazettePhoto>()
  let bytesUsed = 0
  for (const id of plan.placed) {
    const photo = byId.get(id)!
    const storageKey = await deps.photoKey(id)
    const bytes = storageKey ? await deps.store.get(storageKey) : null
    // Deleted between the page loading and now: the gazette goes without it.
    if (!bytes) continue
    bytesUsed += bytes.length
    if (bytesUsed > PRINT_PHOTO_BYTES_MAX) return { status: 'too-large' }
    photos.set(id, {
      id,
      src: `data:image/jpeg;base64,${toBase64(bytes)}`,
      width: photo.width,
      height: photo.height,
      caption: photo.caption,
      byline: gazetteByline(photo, edit(id)),
    })
  }

  // An even count of pages comes before them, so each is a leaf of its own.
  const sheets = await gazetteSheetsAt(
    db,
    { familyId, issueId: issue.id },
    { address: to, recipientId: request.recipientId, posterId: userId },
  )
  const planned = plan.pages.length + sheets.length * 2
  const pdf = await deps.render(
    gazetteHtml(
      {
        familyName: issue.family.name,
        issueId: issue.id,
        total: month?.total ?? 0,
        photos,
        people,
        site: deps.site,
        fonts: deps.fonts,
        greeting: request.greeting,
        afterword: request.afterword,
        from: deps.from,
        sheets,
      },
      plan,
    ),
  )
  const pageCount = pdfPageCount(pdf)
  // The printer charges by the sheet and the layout promised a count. A
  // difference means a page overflowed or came out blank: never post that.
  if (pageCount !== planned) {
    throw new Error(`gazette_page_mismatch planned=${planned} rendered=${pageCount}`)
  }

  // One proof at a time for each household: making another replaces its last,
  // and leaves the proofs of the same issue for the others where they are.
  const mine = and(
    eq(printOrders.userId, userId),
    eq(printOrders.familyId, familyId),
    eq(printOrders.issueId, issue.id),
    eq(printOrders.recipientId, request.recipientId),
    eq(printOrders.status, 'proof'),
  )
  const stale = await db
    .select({ id: printOrders.id, key: printOrders.proofKey })
    .from(printOrders)
    .where(mine)
  const orderId = crypto.randomUUID()
  await deps.store.put(proofKey(familyId, orderId), pdf, 'application/pdf')
  await db.insert(printOrders).values({
    id: orderId,
    familyId,
    issueId: issue.id,
    userId,
    recipientId: request.recipientId,
    proofKey: proofKey(familyId, orderId),
    pageCount,
    sheets: sheets.length ? sheets.map((sheet) => sheet.ref) : null,
    status: 'proof',
    provider: 'lob',
  })
  if (stale.length) {
    await db.delete(printOrders).where(
      inArray(
        printOrders.id,
        stale.map((row) => row.id),
      ),
    )
    await deps.store.remove(stale.map((row) => row.key).filter((value) => !!value) as string[])
  }
  return {
    status: 'made',
    proof: {
      orderId,
      pageCount,
      leftOut: plan.leftOut,
      asks: sheets.map((sheet) => sheet.name),
    },
  }
}
