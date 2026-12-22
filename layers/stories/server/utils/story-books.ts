// One person's book in a family: starting it, who looks after it, and stopping.
//
// The person is asked first, by somebody they know, and the member who starts
// the book says so. What the family would rather nobody asked about is seen
// only by the member who looks after the book; if the person is a member, it is
// in their own copy of their data. Stopping says nothing about why.

import { and, asc, eq, isNull } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { roomMembers } from '#layers/room/server/utils/room-families'
import { gazettePeople } from '#layers/room/server/utils/room-post-people'
import type { ExtensionDb } from '#server/utils/extensions'

import type { StoryCare } from '../../shared/utils/questions'
import { newStoryCode } from '../../shared/utils/story-code'
import type { StoryBookView } from '../../shared/utils/story-types'
import type { StoryBookRow } from '../db/schema'

const { storyBooks } = tables

export async function findBook(
  db: ExtensionDb,
  familyId: string,
  bookId: string,
): Promise<StoryBookRow | null> {
  const [book] = await db
    .select()
    .from(storyBooks)
    .where(and(eq(storyBooks.id, bookId), eq(storyBooks.familyId, familyId)))
  return book ?? null
}

export const booksOf = (db: ExtensionDb, familyId: string): Promise<StoryBookRow[]> =>
  db
    .select()
    .from(storyBooks)
    .where(eq(storyBooks.familyId, familyId))
    .orderBy(asc(storyBooks.createdAt), asc(storyBooks.id))

export type StartBookResult =
  | { status: 'started'; id: string }
  | { status: 'not-in-family' | 'has-one' }

export async function startBook(
  db: ExtensionDb,
  familyId: string,
  userId: string,
  input: { teller: string; name: string; care: StoryCare },
): Promise<StartBookResult> {
  const people = await gazettePeople(db, familyId, userId)
  if (!people.some((person) => person.id === input.teller)) return { status: 'not-in-family' }
  const [book] = await db
    .insert(storyBooks)
    .values({
      familyId,
      tellerId: input.teller,
      name: input.name,
      caretakerId: userId,
      code: newStoryCode(),
      care: input.care,
    })
    .onConflictDoNothing()
    .returning({ id: storyBooks.id })
  return book ? { status: 'started', id: book.id } : { status: 'has-one' }
}

/** Who looks after a book, while they are still in the family. */
export async function caretakerOf(
  db: ExtensionDb,
  book: StoryBookRow,
): Promise<{ id: string; name: string } | null> {
  if (!book.caretakerId) return null
  const members = await roomMembers(db, book.familyId)
  return members.find((member) => member.id === book.caretakerId) ?? null
}

export async function bookView(
  db: ExtensionDb,
  book: StoryBookRow,
  userId: string,
): Promise<StoryBookView> {
  const members = await roomMembers(db, book.familyId)
  const caretaker = members.find((member) => member.id === book.caretakerId) ?? null
  const teller = members.find((member) => member.id === book.tellerId)
  const lookAfter = caretaker?.id === userId
  return {
    id: book.id,
    name: book.name,
    mine: book.tellerId === userId,
    memberName: teller && teller.name !== book.name ? teller.name : null,
    lookedAfterBy: caretaker?.name ?? null,
    lookAfter,
    asking: book.asking,
    title: book.title,
    dedication: book.dedication,
    code: lookAfter ? book.code : null,
    care: lookAfter ? book.care : null,
  }
}

/** A member takes on a book nobody looks after. False when somebody still does. */
export async function lookAfterBook(
  db: ExtensionDb,
  book: StoryBookRow,
  userId: string,
): Promise<boolean> {
  if (await caretakerOf(db, book)) return false
  const taken = await db
    .update(storyBooks)
    .set({ caretakerId: userId })
    .where(
      and(
        eq(storyBooks.id, book.id),
        // Two members at once: the first has it.
        book.caretakerId
          ? eq(storyBooks.caretakerId, book.caretakerId)
          : isNull(storyBooks.caretakerId),
      ),
    )
    .returning({ id: storyBooks.id })
  return taken.length > 0
}

/** The old code stops at once. The new one is on the next sheet that is printed. */
export async function changeCode(db: ExtensionDb, bookId: string): Promise<string> {
  const code = newStoryCode()
  await db.update(storyBooks).set({ code }).where(eq(storyBooks.id, bookId))
  return code
}

/**
 * No more questions, or questions again. Everything told stays as it is. With
 * the questions the code stops too, so that nobody but the family can add to
 * the voice of someone who may no longer be there.
 */
export async function setAsking(db: ExtensionDb, bookId: string, asking: boolean): Promise<void> {
  await db
    .update(storyBooks)
    .set({ asking, code: asking ? newStoryCode() : null })
    .where(and(eq(storyBooks.id, bookId), eq(storyBooks.asking, !asking)))
}

export const setBook = (
  db: ExtensionDb,
  bookId: string,
  change: Partial<Pick<StoryBookRow, 'name' | 'care' | 'title' | 'dedication' | 'plan'>>,
) => db.update(storyBooks).set(change).where(eq(storyBooks.id, bookId))

export async function bookByCode(db: ExtensionDb, code: string): Promise<StoryBookRow | null> {
  const [book] = await db.select().from(storyBooks).where(eq(storyBooks.code, code))
  return book ?? null
}
