// People who get the gazette by post and have no account. A gift for someone's
// mother cannot wait for her to join, and many never will. So a member may add
// one by name, to give them the gazette: nothing else about them is asked, and
// they are in nothing else of the family's (see `roomPostPeople` in the schema).
//
// The member who added someone, and whoever pays for their gazette, may rename
// them, correct their address, and say which member they have become. That is
// asked of the member, not done to them: they are shown who says so and the
// state the gazette goes to, and nothing moves until they say yes
// (layers/print › post-person-joins.ts, which holds what moves).
//
// One nobody pays for is deleted POST_PERSON_UNPAID_DAYS after they were added
// or last at a checkout (the nightly purge), so a gift that was never bought
// leaves no trace of the person it was for.

import {
  and,
  count,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  notInArray,
  or,
  sql,
} from 'drizzle-orm'
import type { SQLWrapper } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { roomMembers, type RoomDb } from './room-families'
import { gazetteRecipients } from './room-gazette-post'

const { roomPostPeople: people, roomGazetteHouseholds: households } = tables

export const POST_PERSON_UNPAID_DAYS = 7
/** People one member may add to one family. A gift list, not an address book. */
export const POST_PEOPLE_MAX = 10

const DAY_MS = 24 * 60 * 60 * 1000

/** Someone a gazette may be posted to, as everyone in the family may know them. */
export interface GazettePerson {
  id: string
  name: string
  /** True for someone with no account, who only gets post. */
  postOnly: boolean
}

export async function postPeople(db: RoomDb, familyId: string) {
  return db
    .select({ id: people.id, name: people.name, addedBy: people.addedBy })
    .from(people)
    .where(and(eq(people.familyId, familyId), isNull(people.joinedAt)))
    .orderBy(people.createdAt, people.id)
}

/** The one person, unless they have since joined. */
export async function findPostPerson(db: RoomDb, familyId: string, personId: string) {
  const [person] = await db
    .select()
    .from(people)
    .where(and(eq(people.id, personId), eq(people.familyId, familyId), isNull(people.joinedAt)))
  return person ?? null
}

/** Who an id stands for now: the member someone has become, or the id itself. */
export async function whoIsNow(db: RoomDb, id: string): Promise<string> {
  const [person] = await db
    .select({ joinedAs: people.joinedAs, joinedAt: people.joinedAt })
    .from(people)
    .where(eq(people.id, id))
  return (person?.joinedAt && person.joinedAs) || id
}

/** Someone is about to pay for them: they are kept while Stripe's page can be paid. */
export async function markPostPersonCheckout(db: RoomDb, id: string, now: Date): Promise<void> {
  await db.update(people).set({ checkoutAt: now }).where(eq(people.id, id))
}

/**
 * Everyone a gazette may be posted to for this member: the members, then the
 * people who only get post. Of those, someone nobody pays for yet is shown
 * only to the member who is adding them.
 */
export async function gazettePeople(
  db: RoomDb,
  familyId: string,
  /** Null for a page or an email that is nobody's in particular. */
  viewerId: string | null,
): Promise<GazettePerson[]> {
  const members = await roomMembers(db, familyId)
  const added = await postPeople(db, familyId)
  const getting = added.length ? new Set(await gazetteRecipients(db, familyId)) : new Set()
  return [
    ...members.map((member) => ({ ...member, postOnly: false })),
    ...added
      .filter((person) => (viewerId && person.addedBy === viewerId) || getting.has(person.id))
      .map(({ id, name }) => ({ id, name, postOnly: true })),
  ]
}

export type AddPostPersonResult = { status: 'added'; id: string } | { status: 'too-many' }

export async function addPostPerson(
  db: RoomDb,
  input: { familyId: string; addedBy: string; name: string },
): Promise<AddPostPersonResult> {
  const [row] = await db
    .select({ total: count() })
    .from(people)
    .where(
      and(
        eq(people.familyId, input.familyId),
        eq(people.addedBy, input.addedBy),
        isNull(people.joinedAt),
      ),
    )
  if ((row?.total ?? 0) >= POST_PEOPLE_MAX) return { status: 'too-many' }
  const [added] = await db.insert(people).values(input).returning({ id: people.id })
  return { status: 'added', id: added!.id }
}

/** True when this member may rename a person, or say that they have joined. */
export async function mayChangePostPerson(
  db: RoomDb,
  familyId: string,
  personId: string,
  userId: string,
): Promise<boolean> {
  const person = await findPostPerson(db, familyId, personId)
  if (!person) return false
  return (
    person.addedBy === userId || (await gazetteRecipients(db, familyId, userId)).includes(personId)
  )
}

export async function renamePostPerson(
  db: RoomDb,
  familyId: string,
  personId: string,
  name: string,
): Promise<void> {
  await db
    .update(people)
    .set({ name })
    .where(and(eq(people.id, personId), eq(people.familyId, familyId)))
}

/** Ids another feature still needs a person for: a gift note being written, a story book. */
type StillNeeded = (db: RoomDb) => SQLWrapper
const needs: StillNeeded[] = []
/** `ids` is a subquery of person ids, which may hold no null. */
export const keepPostPeopleWith = (ids: StillNeeded): void => {
  needs.push(ids)
}
export const clearPostPeopleNeedsForTest = (): void => {
  needs.length = 0
}

/** True for a person no other feature keeps anything of. */
export const notNeeded = (db: RoomDb) =>
  and(...needs.map((ids) => sql`${people.id} not in ${ids(db)}`))

/**
 * Part of an account's deletion: the people this member added go with them,
 * unless someone else has a gazette on record for them, or the family keeps
 * something of theirs, like their stories. Those stay, without the name of who
 * added them.
 */
export const postPeopleOfDeleted = (db: RoomDb, userId: string) => [
  db.delete(people).where(
    and(
      eq(people.addedBy, userId),
      notNeeded(db),
      notInArray(
        people.id,
        db
          .select({ id: households.forUser })
          .from(households)
          .where(and(isNotNull(households.forUser), ne(households.paidBy, userId))),
      ),
    ),
  ),
  db.update(people).set({ addedBy: null }).where(eq(people.addedBy, userId)),
]

/** Delete the people no gazette is on record for, once they have had time to be paid for. */
export async function purgePostPeople(
  db: RoomDb,
  options: { now?: number; limit?: number } = {},
): Promise<{ count: number; truncated: boolean }> {
  const { now = Date.now(), limit = 500 } = options
  const cutoff = new Date(now - POST_PERSON_UNPAID_DAYS * DAY_MS)
  const unpaid = db
    .select({ id: people.id })
    .from(people)
    .where(
      and(
        lt(people.createdAt, cutoff),
        or(isNull(people.checkoutAt), lt(people.checkoutAt, cutoff)),
        or(isNull(people.joinedAt), lt(people.joinedAt, cutoff)),
        notNeeded(db),
        notInArray(
          people.id,
          db
            .select({ id: households.forUser })
            .from(households)
            .where(isNotNull(households.forUser)),
        ),
      ),
    )
    .limit(limit)
  const deleted = await db
    .delete(people)
    .where(inArray(people.id, unpaid))
    .returning({ id: people.id })
  return { count: deleted.length, truncated: deleted.length >= limit }
}
