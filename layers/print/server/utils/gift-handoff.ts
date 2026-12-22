// A gift note from its approval to the post. The task runs this every quarter
// of an hour (tasks/gift-notes.ts) and each run asks everything afresh: is the
// gazette it goes ahead of paid for, are both people still in the family, is
// the photo on it still in the room, where does each of them live today. So a
// refund, a move or a deleted photo is caught by the next run without anything
// having to tell this file.
//
// One hand-off makes one note. The row is claimed before the printer is asked,
// and a try that may or may not have reached the printer stays claimed and is
// tried again under the same key, which the printer remembers for a day. After
// GIFT_RETRY_MS it is given up, since the same key would then print a second.
//
// Nobody is told that it arrived. The giver is written to only when something
// they paid for is not going to happen, or came back, and once.

import {
  and,
  asc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { localParts } from '#layers/post/shared/utils/calendar'
import { roomFamily } from '#layers/room/server/utils/room-families'
import { gazetteHouseholdFor } from '#layers/room/server/utils/room-gazette-post'
import { gazettePeople } from '#layers/room/server/utils/room-post-people'
import type { ExtensionDb } from '#server/utils/extensions'
import { logEvent } from '#server/utils/log'

import type { GiftTrouble } from '../../shared/utils/gift-troubles'
import { handOffDue, LETTER_ZONE } from '../../shared/utils/letter-days'
import type { GiftNoteRow, PrintAddressRow } from '../db/schema'
import type { PrintStore } from './gazette-proof'
import { findAddress, placeKey } from './print-addresses'
import { PrintProviderError, type PrintJobState, type PrintProvider } from './print-provider'
import { giftNotePaidFor } from './gift-purge'
import { mayPostTo } from './print-refusals'

const { giftNotes, printAddresses, roomPhotos, users } = tables

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
/** The printer remembers a key for a day. Four hours of that are kept spare. */
export const GIFT_RETRY_MS = 20 * HOUR
/** A hand-off that has not finished after this long may be tried again. */
const SENDING_STALE_MS = 2 * 60 * 1000
/** One note to an address, and GIFT_GIVER_MAX from a giver, in this long. */
export const GIFT_LIMIT_DAYS = 30
export const GIFT_GIVER_MAX = 5
/** An account must be this old before anything it wrote is posted to anyone. */
export const GIFT_ACCOUNT_AGE_MS = DAY
/** A paid note whose pages nobody has read is mentioned to the giver after this. */
const UNREAD_AFTER_MS = 2 * DAY
/** How long after it was handed over a note's state is still asked for. */
const FOLLOW_DAYS = 60
const FOLLOW_EVERY_MS = 20 * HOUR
/** Each row is a few reads and a call to the printer. The task runs again soon. */
const BATCH = 20

export interface GiftHandOffDeps {
  provider: PrintProvider
  store: Pick<PrintStore, 'get' | 'remove'>
  /** Writes to the giver. False when it could not be sent, to be tried again. */
  tell: (note: GiftNoteRow, trouble: GiftTrouble) => Promise<boolean>
  now: Date
}

export interface GiftReport {
  sent: number
  waiting: number
  failed: number
  told: number
}

const WITHOUT_WORDS = {
  greeting: '',
  words: '',
  signed: '',
  photoId: null,
  proofKey: null,
} as const

/** Write to the giver once about one trouble. A failed email is tried again next time. */
async function tellOnce(
  db: ExtensionDb,
  deps: GiftHandOffDeps,
  note: GiftNoteRow,
): Promise<boolean> {
  if (!note.trouble || note.toldAt || !note.giverId) return false
  const [mine] = await db
    .update(giftNotes)
    .set({ toldAt: deps.now, updatedAt: sql`${giftNotes.updatedAt}` })
    .where(and(eq(giftNotes.id, note.id), isNull(giftNotes.toldAt)))
    .returning({ id: giftNotes.id })
  if (!mine) return false
  if (await deps.tell(note, note.trouble)) return true
  await db
    .update(giftNotes)
    .set({ toldAt: null, updatedAt: sql`${giftNotes.updatedAt}` })
    .where(eq(giftNotes.id, note.id))
  return false
}

/** What stands in the way of a note today, or what it needs to go. */
type Ready =
  | { status: 'go'; to: PrintAddressRow; from: PrintAddressRow; householdId: string }
  | { status: 'wait' }
  | { status: 'trouble'; trouble: GiftTrouble; ends: boolean }

const trouble = (kind: GiftTrouble, ends: boolean): Ready => ({
  status: 'trouble',
  trouble: kind,
  ends,
})

async function readiness(db: ExtensionDb, note: GiftNoteRow, now: Date): Promise<Ready> {
  const { familyId, giverId, recipientId } = note
  if (!giverId || !recipientId) return trouble('left', true)
  // The household it was paid for with, whoever pays now; or, when that is over
  // or there was none, one this giver has paid for since.
  let household = note.householdId ? await gazetteHouseholdFor(db, { id: note.householdId }) : null
  if (!household || household.paid === 'over') {
    household =
      (await gazetteHouseholdFor(db, { familyId, paidBy: giverId, forUser: recipientId })) ??
      household
  }
  // Nobody has paid yet. Not a trouble: they may be about to.
  if (!household) return note.householdId ? trouble('unpaid', true) : { status: 'wait' }
  if (household.paid === 'over') return trouble('unpaid', true)
  if (household.paid === 'wait') return { status: 'wait' }

  const family = await roomFamily(db, giverId, familyId)
  if (!family || family.closed) return trouble('left', true)
  const people = await gazettePeople(db, familyId, giverId)
  if (!people.some((person) => person.id === recipientId)) return trouble('left', true)

  if (note.photoId) {
    const [photo] = await db
      .select({ id: roomPhotos.id })
      .from(roomPhotos)
      .where(and(eq(roomPhotos.id, note.photoId), eq(roomPhotos.familyId, familyId)))
    if (!photo) return trouble('photo', true)
  }
  const [giver] = await db
    .select({ createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, giverId))
  if (!giver) return trouble('left', true)
  if (now.getTime() - giver.createdAt.getTime() < GIFT_ACCOUNT_AGE_MS) return { status: 'wait' }

  const to = await findAddress(db, recipientId)
  const from = await findAddress(db, giverId)
  if (!to || !from) return trouble('address', false)
  if (!(await mayPostTo(db, to))) return trouble('refused', true)
  return { status: 'go', to, from, householdId: household.id }
}

/** Set a note aside for a reason its giver is told. `ends`: it does not go by itself later. */
async function setAside(
  db: ExtensionDb,
  deps: { store: Pick<PrintStore, 'remove'> },
  note: GiftNoteRow,
  kind: GiftTrouble,
  ends: boolean,
): Promise<void> {
  // A photo that has gone takes the pages it was on with it.
  const pagesGo = kind === 'photo'
  await db
    .update(giftNotes)
    .set({
      trouble: kind,
      ...(note.trouble === kind ? {} : { toldAt: null }),
      ...(ends ? { status: pagesGo ? 'draft' : 'failed', addressKey: null, postOn: null } : {}),
      ...(pagesGo ? { photoId: null, proofKey: null, readAt: null } : {}),
      // Another gazette for them would be another household.
      ...(kind === 'unpaid' ? { householdId: null } : {}),
    })
    .where(eq(giftNotes.id, note.id))
  if (pagesGo && note.proofKey) await deps.store.remove([note.proofKey])
}

/** Give one note to the printer, or say why not. */
async function handOver(
  db: ExtensionDb,
  deps: GiftHandOffDeps,
  note: GiftNoteRow,
): Promise<'sent' | 'waiting' | 'failed'> {
  const { now, provider, store } = deps
  const firstTriedAt = note.firstTriedAt ?? now
  // Once the printer may have it, it is only ever finished or given up.
  const tried = note.status === 'sending'
  const giveUp = async () => {
    await setAside(db, deps, note, 'printer', true)
    return 'failed' as const
  }
  if (tried && now.getTime() - firstTriedAt.getTime() > GIFT_RETRY_MS) return giveUp()

  const ready = await readiness(db, note, now)
  if (ready.status === 'wait') return 'waiting'
  if (ready.status === 'trouble') {
    if (tried) return ready.ends ? giveUp() : 'waiting'
    await setAside(db, deps, note, ready.trouble, ready.ends)
    return ready.ends ? 'failed' : 'waiting'
  }
  const pdf = note.proofKey ? await store.get(note.proofKey) : null
  if (!pdf) return giveUp()

  // Claim it. The limits are asked inside the statement, so two notes to one
  // address, or many from one giver, cannot both pass a count taken before.
  const key = await placeKey(ready.to)
  const since = Math.floor((now.getTime() - GIFT_LIMIT_DAYS * DAY) / 1000)
  const recent = sql`from gift_notes as other where other.id <> ${note.id} and other.status in ('sending', 'printing', 'posted', 'returned') and coalesce(other.sent_at, other.first_tried_at) > ${since}`
  const [claimed] = await db
    .update(giftNotes)
    .set({
      status: 'sending',
      addressKey: key,
      firstTriedAt,
      householdId: ready.householdId,
      trouble: null,
      toldAt: null,
      // The run's own clock, which the stale check above is read by.
      updatedAt: now,
    })
    .where(
      and(
        eq(giftNotes.id, note.id),
        sql`not exists (select 1 ${recent} and other.address_key = ${key})`,
        sql`(select count(*) ${recent} and other.giver_id = ${note.giverId}) < ${GIFT_GIVER_MAX}`,
        or(
          and(eq(giftNotes.status, 'approved'), eq(giftNotes.proofKey, note.proofKey!)),
          and(
            eq(giftNotes.status, 'sending'),
            lt(giftNotes.updatedAt, new Date(now.getTime() - SENDING_STALE_MS)),
          ),
        ),
      ),
    )
    .returning()
  if (!claimed) {
    const [still] = await db.select().from(giftNotes).where(eq(giftNotes.id, note.id))
    // Another run has it, or the giver has just stopped or changed it.
    if (still?.status !== 'approved' || still.proofKey !== note.proofKey) return 'waiting'
    await setAside(db, deps, note, 'taken', true)
    return 'failed'
  }

  let state: PrintJobState
  try {
    state = await provider.createOrder({
      to: ready.to,
      from: ready.from,
      pdf,
      // The moment of the first try is part of it, so one that was stopped and
      // approved again is a new note, and one tried again is not.
      // Read back from the row, which keeps whole seconds: the next try reads it there.
      idempotencyKey: `gift-${note.id}-${claimed.firstTriedAt!.getTime()}`,
      description: 'Gift note',
    })
  } catch (error) {
    if (!(error instanceof PrintProviderError)) throw error
    logEvent('error', 'gift_note_refused', { code: error.code })
    // It may have reached the printer all the same: it stays claimed.
    if (error.retry) return 'waiting'
    await setAside(db, deps, note, 'printer', true)
    return 'failed'
  }

  await db.batch([
    db
      .update(giftNotes)
      .set({
        ...WITHOUT_WORDS,
        status: state.status,
        providerId: state.id,
        live: provider.mode === 'live',
        sentAt: now,
        stoppableUntil: state.stoppableUntil,
        expectedOn: state.expectedOn,
        postedAt: state.postedAt,
        checkedAt: now,
      })
      .where(eq(giftNotes.id, note.id)),
    db
      .update(printAddresses)
      .set({ usedAt: now })
      .where(inArray(printAddresses.id, [ready.to.id, ready.from.id])),
  ])
  await store.remove([note.proofKey!])
  return 'sent'
}

/**
 * Notes whose photo has left the room, paid for or not: the pages go at once,
 * and with them the only copy of the picture print was holding.
 */
export async function dropMissingPhotos(
  db: ExtensionDb,
  deps: { store: Pick<PrintStore, 'remove'> },
): Promise<void> {
  const rows = await db
    .select()
    .from(giftNotes)
    .where(
      and(
        isNotNull(giftNotes.photoId),
        notInArray(giftNotes.status, ['sending']),
        notInArray(giftNotes.photoId, db.select({ id: roomPhotos.id }).from(roomPhotos)),
      ),
    )
    .limit(BATCH)
  for (const note of rows) await setAside(db, deps, note, 'photo', true)
}

/**
 * Keeps the household with a note as soon as it is paid for, however far off
 * the note's day is. Someone may take over paying before then, and the note is
 * still the one that was paid for with it.
 */
async function rememberHouseholds(db: ExtensionDb): Promise<void> {
  const theirs = sql`from room_gazette_households as house where house.family_id = gift_notes.family_id and house.paid_by = gift_notes.giver_id and house.for_user = gift_notes.recipient_id`
  await db
    .update(giftNotes)
    .set({
      householdId: sql`(select house.id ${theirs} order by house.created_at desc, house.id desc limit 1)`,
      updatedAt: sql`${giftNotes.updatedAt}`,
    })
    .where(
      and(
        isNull(giftNotes.householdId),
        inArray(giftNotes.status, ['draft', 'approved']),
        sql`exists (select 1 ${theirs})`,
      ),
    )
}

/** Paid for, and nobody has read the pages: the giver may think it is on its way. */
async function mentionUnread(db: ExtensionDb, deps: GiftHandOffDeps): Promise<void> {
  const rows = await db
    .select()
    .from(giftNotes)
    .where(
      and(
        eq(giftNotes.status, 'draft'),
        isNull(giftNotes.trouble),
        lt(giftNotes.updatedAt, new Date(deps.now.getTime() - UNREAD_AFTER_MS)),
        giftNotePaidFor(db),
      ),
    )
    .limit(BATCH)
  for (const note of rows) {
    const household = await gazetteHouseholdFor(
      db,
      note.householdId
        ? { id: note.householdId }
        : { familyId: note.familyId, paidBy: note.giverId!, forUser: note.recipientId! },
    )
    // Refunded or late: nothing is due, so there is nothing to mention.
    await db
      .update(giftNotes)
      .set(
        household?.paid === 'paid'
          ? { trouble: 'unread', householdId: household.id }
          : { updatedAt: deps.now },
      )
      .where(and(eq(giftNotes.id, note.id), eq(giftNotes.status, 'draft')))
  }
}

/** Runs one piece of work, so that its failure is counted and stops nothing else. */
type Attempt = (work: () => Promise<unknown>) => Promise<void>

/** Ask the printer to stop one it has not started, when the money went back. */
async function stopRefunded(
  db: ExtensionDb,
  deps: GiftHandOffDeps,
  attempt: Attempt,
): Promise<void> {
  const rows = await db
    .select()
    .from(giftNotes)
    .where(
      and(
        eq(giftNotes.status, 'printing'),
        sql`${giftNotes.stoppableUntil} > ${Math.floor(deps.now.getTime() / 1000)}`,
        isNotNull(giftNotes.householdId),
      ),
    )
    .orderBy(asc(giftNotes.checkedAt), asc(giftNotes.id))
    .limit(BATCH)
  for (const note of rows) {
    const mine = eq(giftNotes.id, note.id)
    // Looked at, whatever comes of it: the next run starts with the others.
    await db.update(giftNotes).set({ checkedAt: deps.now }).where(mine)
    await attempt(async () => {
      const household = await gazetteHouseholdFor(db, { id: note.householdId! })
      if (household && household.paid !== 'over') return
      if (!note.providerId || !(await deps.provider.cancelOrder(note.providerId))) return
      await db
        .update(giftNotes)
        .set({ status: 'stopped', addressKey: null, stoppableUntil: null })
        .where(mine)
    })
  }
}

/** Ask the printer, once a day, where each note has got to, and whether it came back. */
async function follow(db: ExtensionDb, deps: GiftHandOffDeps, attempt: Attempt): Promise<void> {
  const { now, provider } = deps
  const rows = await db
    .select()
    .from(giftNotes)
    .where(
      and(
        inArray(giftNotes.status, ['printing', 'posted']),
        isNotNull(giftNotes.providerId),
        // A test note is never printed, and a live key cannot ask after it.
        eq(giftNotes.live, provider.mode === 'live'),
        sql`${giftNotes.sentAt} > ${Math.floor((now.getTime() - FOLLOW_DAYS * DAY) / 1000)}`,
        lt(giftNotes.checkedAt, new Date(now.getTime() - FOLLOW_EVERY_MS)),
      ),
    )
    .orderBy(asc(giftNotes.checkedAt))
    .limit(BATCH)
  for (const note of rows) {
    const mine = and(eq(giftNotes.id, note.id), ne(giftNotes.status, 'stopped'))
    // Asked, whatever the answer: one the printer cannot tell us about must not
    // be first in line every day.
    await db.update(giftNotes).set({ checkedAt: now }).where(mine)
    await attempt(async () => {
      const state = await provider.getOrder(note.providerId!)
      await db
        .update(giftNotes)
        .set({
          status: state.status,
          stoppableUntil: state.stoppableUntil,
          expectedOn: state.expectedOn ?? note.expectedOn,
          postedAt: state.postedAt ?? note.postedAt,
          ...(state.status === 'returned' ? { trouble: 'returned' as const, toldAt: null } : {}),
          ...(state.status === 'stopped' ? { addressKey: null } : {}),
        })
        .where(mine)
    })
  }
}

/** Everything due now. One note's failure never stops the others. */
export async function runGiftNotes(db: ExtensionDb, deps: GiftHandOffDeps): Promise<GiftReport> {
  const { now } = deps
  const report: GiftReport = { sent: 0, waiting: 0, failed: 0, told: 0 }
  const attempt: Attempt = async (work) => {
    try {
      await work()
    } catch (error) {
      report.failed += 1
      const code = error instanceof PrintProviderError ? error.code : String(error)
      logEvent('error', 'gift_note_step_failed', { code })
    }
  }

  await attempt(() => dropMissingPhotos(db, deps))
  await attempt(() => rememberHouseholds(db))
  const today = localParts(now, LETTER_ZONE).date
  // One already tried is tried again on any day: its key runs out in one.
  const tried = and(
    eq(giftNotes.status, 'sending'),
    lt(giftNotes.updatedAt, new Date(now.getTime() - SENDING_STALE_MS)),
  )
  const approved = and(eq(giftNotes.status, 'approved'), lte(giftNotes.postOn, today))
  const due = await db
    .select()
    .from(giftNotes)
    .where(handOffDue(today, now) ? or(approved, tried) : tried)
    // The one looked at longest ago first, so waiting ones cannot starve the rest.
    .orderBy(asc(giftNotes.checkedAt), asc(giftNotes.postOn), asc(giftNotes.id))
    .limit(BATCH)
  for (const note of due) {
    await attempt(async () => {
      const result = await handOver(db, deps, note)
      report[result] += 1
      if (result === 'waiting') {
        await db
          .update(giftNotes)
          .set({ checkedAt: now, updatedAt: sql`${giftNotes.updatedAt}` })
          .where(eq(giftNotes.id, note.id))
      }
    })
  }
  await attempt(() => mentionUnread(db, deps))
  await attempt(() => stopRefunded(db, deps, attempt))
  await attempt(() => follow(db, deps, attempt))

  const untold = await db
    .select()
    .from(giftNotes)
    .where(
      and(isNotNull(giftNotes.trouble), isNull(giftNotes.toldAt), isNotNull(giftNotes.giverId)),
    )
    .limit(BATCH)
  for (const note of untold) {
    await attempt(async () => {
      if (await tellOnce(db, deps, note)) report.told += 1
    })
  }
  return report
}
