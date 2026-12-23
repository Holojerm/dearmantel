// Someone who only got post has joined the family. Whoever added them, or pays
// for their gazette, says which member they are, and that member is asked. They
// are told who says so and the state the gazette goes to, and nothing else:
// picking the wrong Rose must not show one woman another's street.
//
// On their yes the household, the orders, the note and anything else kept under
// the old id become theirs in one batch. Their own address stands if they have
// saved one; otherwise the one typed for them moves, still marked as typed. The
// old row stays a while to say who they became, for a payment on its way.

import type { BatchItem } from 'drizzle-orm/batch'
import { and, eq, inArray, isNull, sql } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { roomMembers } from '#layers/room/server/utils/room-families'
import { gazetteRecipients } from '#layers/room/server/utils/room-gazette-post'
import {
  findPostPerson,
  mayChangePostPerson,
  notNeeded,
} from '#layers/room/server/utils/room-post-people'
import type { ExtensionDb } from '#server/utils/extensions'

import type { PrintStore } from './gazette-proof'
import { addressStates, findAddress } from './print-addresses'

const {
  giftNotes,
  printAddresses,
  printOrders,
  roomGazetteHouseholds: households,
  roomPostPeople: people,
} = tables

/** What another layer keeps under a person's id. */
interface Mover {
  /** What it has for them, to finish "It also makes yours …". Null for nothing. */
  holds(db: ExtensionDb, id: string): Promise<string | null>
  /** Moved in the same batch as the rest. */
  move(db: ExtensionDb, from: string, to: string): BatchItem<'sqlite'>[]
}
const movers: Mover[] = []
export const registerPostPersonMover = (mover: Mover): void => {
  movers.push(mover)
}
export const clearPostPersonMoversForTest = (): void => {
  movers.length = 0
}

export type SayJoinedResult = 'asked' | 'gone' | 'not-member' | 'has-gazette' | 'not-you'

/**
 * Say which member someone has become, or, with null, take that back. Never
 * oneself: a yes hands over the address and the gazette, and nobody may ask
 * and answer. While somebody pays for the gazette, only they may say.
 */
export async function sayJoined(
  db: ExtensionDb,
  familyId: string,
  userId: string,
  personId: string,
  memberId: string | null,
): Promise<SayJoinedResult> {
  if (!(await mayChangePostPerson(db, familyId, personId, userId))) return 'gone'
  if (memberId) {
    if (memberId === userId) return 'not-you'
    const paid = (await gazetteRecipients(db, familyId)).includes(personId)
    if (paid && !(await gazetteRecipients(db, familyId, userId)).includes(personId)) return 'gone'
    const members = await roomMembers(db, familyId)
    if (!members.some((member) => member.id === memberId)) return 'not-member'
    if ((await gazetteRecipients(db, familyId)).includes(memberId)) return 'has-gazette'
  }
  await db
    .update(people)
    .set({ joinedAs: memberId })
    .where(and(eq(people.id, personId), isNull(people.joinedAt)))
  return 'asked'
}

export interface JoinQuestion {
  personId: string
  /** The name typed for them. */
  name: string
  /** The member who says so, by the name they chose; null when they have gone. */
  askedBy: string | null
  addressState: string | null
  /** What else a yes hands over, in words. */
  also: string[]
}

/** What this member is asked: whether they are someone the gazette is posted to. */
export async function joinQuestions(
  db: ExtensionDb,
  familyId: string,
  memberId: string,
): Promise<JoinQuestion[]> {
  const rows = await db
    .select()
    .from(people)
    .where(
      and(eq(people.familyId, familyId), eq(people.joinedAs, memberId), isNull(people.joinedAt)),
    )
  if (!rows.length) return []
  const names = new Map((await roomMembers(db, familyId)).map((one) => [one.id, one.name]))
  const states = await addressStates(
    db,
    rows.map((row) => row.id),
  )
  return Promise.all(
    rows.map(async (row) => {
      const also = await Promise.all(movers.map((mover) => mover.holds(db, row.id)))
      return {
        personId: row.id,
        name: row.name,
        askedBy: (row.addedBy && names.get(row.addedBy)) || null,
        addressState: states.get(row.id) ?? null,
        also: also.filter((one) => one !== null),
      }
    }),
  )
}

export type AnswerJoinResult = 'joined' | 'declined' | 'gone' | 'has-gazette'

export async function answerJoin(
  db: ExtensionDb,
  familyId: string,
  memberId: string,
  personId: string,
  yes: boolean,
  now: Date,
): Promise<AnswerJoinResult> {
  const person = await findPostPerson(db, familyId, personId)
  if (!person || person.joinedAs !== memberId) return 'gone'
  if (!yes) {
    await db.update(people).set({ joinedAs: null }).where(eq(people.id, personId))
    return 'declined'
  }
  if ((await gazetteRecipients(db, familyId)).includes(memberId)) return 'has-gazette'

  const own = await findAddress(db, memberId)
  await db.batch([
    db.update(people).set({ joinedAt: now }).where(eq(people.id, personId)),
    db.update(households).set({ forUser: memberId }).where(eq(households.forUser, personId)),
    db
      .update(printOrders)
      .set({ recipientId: memberId })
      .where(eq(printOrders.recipientId, personId)),
    // A giver who has also written to the member keeps that one: a person gets
    // one note from a giver. The other is left behind and swept.
    db
      .update(giftNotes)
      .set({ recipientId: memberId })
      .where(
        and(
          eq(giftNotes.recipientId, personId),
          sql`not exists (select 1 from gift_notes as other where other.family_id = ${familyId} and other.recipient_id = ${memberId} and other.giver_id = ${giftNotes.giverId})`,
        ),
      ),
    own
      ? db.delete(printAddresses).where(eq(printAddresses.userId, personId))
      : db
          .update(printAddresses)
          .set({ userId: memberId })
          .where(eq(printAddresses.userId, personId)),
    ...movers.flatMap((mover) => mover.move(db, personId, memberId)),
  ])
  return 'joined'
}

/**
 * Take away someone who only gets post, whose gazette nobody pays for. When
 * another feature keeps something of theirs, a family's stories, their name
 * stays with it and only the address and the notes go.
 */
export async function removePostPerson(
  db: ExtensionDb,
  store: Pick<PrintStore, 'remove'>,
  personId: string,
): Promise<void> {
  // One that is with the printer stays as it is, naming nobody.
  const open = and(
    eq(giftNotes.recipientId, personId),
    inArray(giftNotes.status, ['draft', 'approved', 'stopped', 'failed']),
  )
  const pages = await db.select({ key: giftNotes.proofKey }).from(giftNotes).where(open)
  await db.batch([
    db.delete(giftNotes).where(open),
    db.update(giftNotes).set({ recipientId: null }).where(eq(giftNotes.recipientId, personId)),
    db.delete(printAddresses).where(eq(printAddresses.userId, personId)),
    // After the notes, which are one of the things a person is kept for.
    db.delete(people).where(and(eq(people.id, personId), notNeeded(db))),
  ])
  await store.remove(pages.flatMap((page) => (page.key ? [page.key] : [])))
}
