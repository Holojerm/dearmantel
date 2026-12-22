// A gift note up to its hand-off: the giver writes it, its pages are made,
// they read them, and only then can they say it may go. Any change to the words
// takes that back, so nothing is ever printed that the giver has not read.
// gift-handoff.ts takes it from there.
//
// A note is the giver's own. No route shows it, or that it exists, to anyone
// else in the family: it is written to one person, who has not had it yet.

import { and, eq, inArray, isNotNull, isNull } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { localParts } from '#layers/post/shared/utils/calendar'
import type { ExtensionDb } from '#server/utils/extensions'

import type { GiftNoteView, GiftWords } from '../../shared/utils/gift-types'
import {
  arrivalWindow,
  LETTER_ZONE,
  letterDayBounds,
  nextHandOff,
  planLetter,
} from '../../shared/utils/letter-days'
import type { GiftNoteRow } from '../db/schema'
import type { PrintStore } from './gazette-proof'
import { giftHtml, GIFT_PAGES, type GiftNoteContent } from './gift-html'
import { pdfPageCount, toBase64 } from './pdf-renderer'
import type { PrintProvider } from './print-provider'

const { giftNotes } = tables

/** The notes a giver may still write. After these it is with the printer. */
const OPEN = ['draft', 'approved', 'stopped', 'failed'] as const
const isOpen = (note: GiftNoteRow) => (OPEN as readonly string[]).includes(note.status)

export const giftProofKey = (familyId: string, noteId: string) =>
  `print/${familyId}/gift-${noteId}-${crypto.randomUUID()}.pdf`

export async function findGiftNote(
  db: ExtensionDb,
  giverId: string,
  familyId: string,
  recipientId: string,
): Promise<GiftNoteRow | null> {
  const [row] = await db
    .select()
    .from(giftNotes)
    .where(
      and(
        eq(giftNotes.familyId, familyId),
        eq(giftNotes.giverId, giverId),
        eq(giftNotes.recipientId, recipientId),
      ),
    )
  return row ?? null
}

/** The notes one person is giving in one family. */
export async function giftNotesOf(
  db: ExtensionDb,
  giverId: string,
  familyId: string,
): Promise<GiftNoteRow[]> {
  return db
    .select()
    .from(giftNotes)
    .where(and(eq(giftNotes.familyId, familyId), eq(giftNotes.giverId, giverId)))
}

/**
 * The day it goes, or went, and the days it should arrive between. A
 * note approved for a day that has gone by, because it was paid for later or
 * the printer was closed, goes on the next one.
 */
function planOf(note: GiftNoteRow, now: Date) {
  if (note.sentAt && !isOpen(note)) {
    const handOff = localParts(note.sentAt, LETTER_ZONE).date
    return { handOff, ...arrivalWindow(handOff), chance: 'safe' as const }
  }
  const plan = planLetter(note.arriveBy, now)
  if (note.status !== 'approved' || !note.postOn || note.postOn < nextHandOff(now)) {
    return plan
  }
  return { ...plan, handOff: note.postOn, ...arrivalWindow(note.postOn) }
}

const iso = (at: Date | null) => at?.toISOString() ?? null

export const giftNoteView = (note: GiftNoteRow, now: Date): GiftNoteView => ({
  id: note.id,
  status: note.status,
  words: {
    greeting: note.greeting,
    words: note.words,
    signed: note.signed,
    photoId: note.photoId,
  },
  arriveBy: note.arriveBy,
  made: note.proofKey !== null,
  read: note.readAt !== null,
  plan: planOf(note, now),
  live: note.live,
  stoppableUntil: iso(note.stoppableUntil),
  expectedOn: note.expectedOn,
  sentAt: iso(note.sentAt),
  postedAt: iso(note.postedAt),
  trouble: note.trouble,
})

const FRESH = {
  status: 'draft',
  readAt: null,
  proofKey: null,
  addressKey: null,
  // What is left of one that was stopped at the printer.
  providerId: null,
  sentAt: null,
  stoppableUntil: null,
  expectedOn: null,
  firstTriedAt: null,
  // Looked up afresh: they may have been refunded, and given it again.
  householdId: null,
  trouble: null,
  toldAt: null,
} as const

/**
 * Keep the giver's words. Pages made from the ones before are deleted, and a
 * note that was ready to go is not any more: nothing is posted until the
 * pages made from these words have been read. False when it is with the printer.
 */
export async function writeGiftNote(
  db: ExtensionDb,
  store: Pick<PrintStore, 'remove'>,
  who: { giverId: string; familyId: string; recipientId: string },
  words: GiftWords,
): Promise<GiftNoteRow | null> {
  const current = await findGiftNote(db, who.giverId, who.familyId, who.recipientId)
  if (current && !isOpen(current)) return null
  const [saved] = current
    ? await db
        .update(giftNotes)
        .set({ ...words, ...FRESH })
        .where(and(eq(giftNotes.id, current.id), inArray(giftNotes.status, [...OPEN])))
        .returning()
    : await db
        .insert(giftNotes)
        .values({ ...who, ...words, status: 'draft', provider: 'lob' })
        .onConflictDoNothing()
        .returning()
  if (saved && current?.proofKey) await store.remove([current.proofKey])
  return saved ?? null
}

export interface GiftPagesDeps {
  store: PrintStore
  render: (html: string) => Promise<Uint8Array>
  /** The chosen photo's file and shape, or null when it has left the room. */
  photo: (id: string) => Promise<{ key: string; width: number; height: number } | null>
  document: Pick<GiftNoteContent, 'giverName' | 'familyName' | 'site' | 'support' | 'fonts'>
}

export type GiftPagesResult = 'made' | 'gone' | 'no-photo' | 'too-long'

/** Make the two pages, exactly as they would be printed, and keep them. */
export async function makeGiftPages(
  db: ExtensionDb,
  deps: GiftPagesDeps,
  note: GiftNoteRow,
): Promise<GiftPagesResult> {
  if (!isOpen(note) || !note.words) return 'gone'
  let photo: GiftNoteContent['photo'] = null
  if (note.photoId) {
    const found = await deps.photo(note.photoId)
    const bytes = found && (await deps.store.get(found.key))
    // Someone deleted it since. The giver chose it, so they are told.
    if (!found || !bytes) return 'no-photo'
    photo = {
      src: `data:image/jpeg;base64,${toBase64(bytes)}`,
      width: found.width,
      height: found.height,
    }
  }
  const pdf = await deps.render(
    giftHtml({
      ...deps.document,
      greeting: note.greeting,
      words: note.words,
      signed: note.signed,
      photo,
    }),
  )
  // The layout counts lines short, so this is rare: very wide letters. A page
  // that ran over would cost another sheet and split the note in two.
  if (pdfPageCount(pdf) !== GIFT_PAGES) return 'too-long'

  const key = giftProofKey(note.familyId, note.id)
  await deps.store.put(key, pdf, 'application/pdf')
  // Only on the words it was made from: they may have been changed in another tab.
  const [kept] = await db
    .update(giftNotes)
    .set({ ...FRESH, proofKey: key })
    .where(
      and(
        eq(giftNotes.id, note.id),
        inArray(giftNotes.status, [...OPEN]),
        eq(giftNotes.words, note.words),
        eq(giftNotes.greeting, note.greeting),
        eq(giftNotes.signed, note.signed),
        note.photoId ? eq(giftNotes.photoId, note.photoId) : isNull(giftNotes.photoId),
      ),
    )
    .returning({ id: giftNotes.id })
  const stale = kept ? note.proofKey : key
  if (stale) await deps.store.remove([stale])
  return kept ? 'made' : 'gone'
}

/** The pages, for the giver who opens them. Opening them is what lets them say yes. */
export async function readGiftPages(
  db: ExtensionDb,
  store: Pick<PrintStore, 'get'>,
  note: GiftNoteRow,
  now: Date,
): Promise<Uint8Array | null> {
  if (!note.proofKey) return null
  const pdf = await store.get(note.proofKey)
  if (pdf && !note.readAt) {
    await db
      .update(giftNotes)
      .set({ readAt: now })
      .where(and(eq(giftNotes.id, note.id), eq(giftNotes.proofKey, note.proofKey)))
  }
  return pdf
}

export type ApproveResult = 'approved' | 'gone' | 'unread' | 'bad-day'

/**
 * The giver has read the pages and says it may go, by the day they name or as
 * soon as it can. It waits for that day, and for the gazette to be paid for.
 */
export async function approveGiftNote(
  db: ExtensionDb,
  note: GiftNoteRow,
  arriveBy: string | null,
  now: Date,
): Promise<ApproveResult> {
  if (!isOpen(note)) return 'gone'
  if (!note.proofKey || !note.readAt) return 'unread'
  if (arriveBy !== null) {
    const { first, last } = letterDayBounds(now)
    if (arriveBy < first || arriveBy > last) return 'bad-day'
  }
  const [approved] = await db
    .update(giftNotes)
    .set({
      status: 'approved',
      arriveBy,
      postOn: planLetter(arriveBy, now).handOff,
      addressKey: null,
      firstTriedAt: null,
      householdId: null,
      trouble: null,
      toldAt: null,
    })
    .where(
      and(
        eq(giftNotes.id, note.id),
        inArray(giftNotes.status, [...OPEN]),
        eq(giftNotes.proofKey, note.proofKey),
        isNotNull(giftNotes.readAt),
      ),
    )
    .returning({ id: giftNotes.id })
  return approved ? 'approved' : 'gone'
}

/**
 * Stop a note: here while we hold it, at the printer in its first hours, and
 * otherwise not at all. The gazette goes on: that is cancelled on its own page.
 */
export async function stopGiftNote(
  db: ExtensionDb,
  provider: PrintProvider | null,
  note: GiftNoteRow,
  now: Date,
): Promise<'stopped' | 'too-late'> {
  if (note.status === 'approved') {
    const [stopped] = await db
      .update(giftNotes)
      .set({ status: 'stopped', postOn: null })
      .where(and(eq(giftNotes.id, note.id), eq(giftNotes.status, 'approved')))
      .returning({ id: giftNotes.id })
    return stopped ? 'stopped' : 'too-late'
  }
  if (note.status !== 'printing' || !note.providerId || !provider) return 'too-late'
  const stopped = await provider.cancelOrder(note.providerId)
  await db
    .update(giftNotes)
    .set(
      stopped
        ? { status: 'stopped', addressKey: null, stoppableUntil: null, checkedAt: now }
        : { stoppableUntil: null, checkedAt: now },
    )
    .where(eq(giftNotes.id, note.id))
  return stopped ? 'stopped' : 'too-late'
}
