// A family for the tests of stories: Ann looks after what Rose, who has no
// account, tells the Lees. Bob is in the family too. Mia is a member who can be
// asked herself. Storage is a map.

import { env } from 'cloudflare:test'
import { drizzle } from 'drizzle-orm/d1'

import {
  clearRoomFamiliesForTest,
  registerRoomFamilies,
} from '#layers/room/server/utils/room-families'
import * as schema from '~~/server/db/schema'

import type { StoryAnswerRow, StoryBookRow } from '../server/db/schema'
import {
  addPiece,
  closePart,
  findAnswer,
  giveAnswer,
  startAnswer,
  startPart,
  type StoryStore,
  type StoryWho,
} from '../server/utils/story-answers'
import { findBook, startBook } from '../server/utils/story-books'
import { CAREFUL } from '../shared/utils/questions'

export { schema }
export const db = drizzle(env.DB, { schema })
export const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
export const NOW = new Date('2027-03-14T18:00:00Z')
export const DAY = 24 * 60 * 60 * 1000
export const after = (ms: number) => new Date(NOW.getTime() + ms)

export const world = {
  members: [] as { id: string; name: string }[],
  files: new Map<string, Uint8Array>(),
}
export const store: StoryStore = {
  get: async (key) => world.files.get(key) ?? null,
  put: async (key, bytes) => void world.files.set(key, bytes.slice()),
  remove: async (keys) => {
    for (const key of keys) world.files.delete(key)
  },
  removeUnder: async (prefix) => {
    for (const key of world.files.keys()) if (key.startsWith(prefix)) world.files.delete(key)
  },
}

const TABLES = [
  schema.storyWords,
  schema.storyParts,
  schema.storyAnswers,
  schema.storyQuestions,
  schema.storyEditions,
  schema.storyBooks,
  schema.roomPostPeople,
  schema.roomPhotos,
  schema.users,
]

export async function freshWorld(): Promise<void> {
  for (const table of TABLES) await db.delete(table)
  world.files = new Map()
  world.members = [
    { id: 'ann', name: 'Ann' },
    { id: 'bob', name: 'Bob' },
    { id: 'mia', name: 'Mia' },
  ]
  for (const { id, name } of world.members) {
    await db.insert(schema.users).values({ id, email: `${id}@example.com`, name })
  }
  await db
    .insert(schema.roomPostPeople)
    .values({ id: 'rose', familyId: LEES, name: 'Rose', addedBy: 'ann' })
  clearRoomFamiliesForTest()
  registerRoomFamilies({
    membership: async (_db, userId, familyId) =>
      familyId === LEES && world.members.some((one) => one.id === userId)
        ? { id: LEES, name: 'The Lees', closed: false, organiser: userId === 'ann' }
        : null,
    list: async () => [],
    members: async (_db, familyId) => (familyId === LEES ? world.members : []),
    start: async () => ({ status: 'unavailable' }),
  })
}

export async function bookOf(teller = 'rose', by = 'ann'): Promise<StoryBookRow> {
  const name = teller === 'rose' ? 'Rose' : 'Mia'
  const result = await startBook(db, LEES, by, { teller, name, care: CAREFUL })
  if (result.status !== 'started') throw new Error(result.status)
  return (await findBook(db, LEES, result.id))!
}

export const ann: StoryWho = { as: 'member', userId: 'ann' }
export const bob: StoryWho = { as: 'member', userId: 'bob' }
export const tablet: StoryWho = { as: 'device', key: 'a'.repeat(43) }
export const stranger: StoryWho = { as: 'device', key: 'b'.repeat(43) }

export async function begin(
  book: StoryBookRow,
  who: StoryWho,
  kind: 'voice' | 'typed' | 'page' = 'voice',
  now = NOW,
): Promise<StoryAnswerRow> {
  const input = { questionId: null, kind, toldOn: '2027-03-14' }
  const result = await startAnswer(db, book, who, input, now)
  if (result.status !== 'started') throw new Error(result.status)
  return result.answer
}

/** A recording of `parts` parts of two pieces each, given to the family. */
export async function told(
  book: StoryBookRow,
  who: StoryWho = ann,
  parts = 1,
  now = NOW,
): Promise<StoryAnswerRow> {
  const answer = await begin(book, who, 'voice', now)
  for (let position = 0; position < parts; position++) {
    const part = await startPart(db, answer, { position, type: 'audio/webm' })
    if (part.status !== 'ready') throw new Error(part.status)
    await addPiece(db, store, answer, part.part.id, 0, new Uint8Array(2_000).fill(1))
    await addPiece(db, store, answer, part.part.id, 1, new Uint8Array(2_000).fill(2))
    await closePart(db, store, answer, part.part.id, { seconds: 12, heard: true })
  }
  await giveAnswer(db, answer, now)
  return (await findAnswer(db, book.id, answer.id))!
}
