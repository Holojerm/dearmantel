// A family for the gift tests: Ann, Bob and Rose are members, and each test
// adds what it is about. The printer and the store are counted, not real.

import { env } from 'cloudflare:test'
import { and, eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'

import {
  clearRoomFamiliesForTest,
  registerRoomFamilies,
} from '#layers/room/server/utils/room-families'
import * as schema from '~~/server/db/schema'

import type { GiftHandOffDeps } from '../server/utils/gift-handoff'
import { approveGiftNote, findGiftNote, writeGiftNote } from '../server/utils/gift-notes'
import {
  PrintProviderError,
  type PrintJob,
  type PrintProvider,
} from '../server/utils/print-provider'
import type { PostalAddress } from '../shared/utils/print-types'

export const db = drizzle(env.DB, { schema })
export const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
/** A Wednesday, 09:00 in California. */
export const NOW = new Date('2027-04-21T16:00:00Z')
export const DAY = 24 * 60 * 60 * 1000
export const after = (ms: number) => new Date(NOW.getTime() + ms)

export const street = (line1: string, more: Partial<PostalAddress> = {}): PostalAddress => ({
  name: 'Rose Lee',
  line1,
  line2: null,
  city: 'Chicago',
  state: 'IL',
  zip: '60614',
  ...more,
})

export const world = {
  members: [] as { id: string; name: string }[],
  closed: false,
  files: new Map<string, Uint8Array>(),
  jobs: [] as PrintJob[],
  told: [] as string[],
  /** What the printer answers next, instead of taking the job. */
  refuse: null as PrintProviderError | null,
  cancel: true,
  state: 'printing' as 'printing' | 'posted' | 'returned',
}

export const provider: PrintProvider = {
  name: 'lob',
  mode: 'test',
  verifyAddress: async (address) => ({ status: 'deliverable', address }),
  async createOrder(job) {
    if (world.refuse) throw world.refuse
    world.jobs.push(job)
    return {
      id: `ltr_${world.jobs.length}`,
      status: 'printing',
      stoppableUntil: after(4 * 60 * 60 * 1000),
      expectedOn: '2027-04-30',
      postedAt: null,
    }
  },
  getOrder: async (id) => ({
    id,
    status: world.state,
    stoppableUntil: null,
    expectedOn: null,
    postedAt: null,
  }),
  cancelOrder: async () => world.cancel,
}

export const store = {
  get: async (key: string) => world.files.get(key) ?? null,
  put: async (key: string, bytes: Uint8Array) => void world.files.set(key, bytes),
  remove: async (keys: string[]) => {
    for (const key of keys) world.files.delete(key)
  },
}

export const handOffAt = (now: Date): GiftHandOffDeps => ({
  provider,
  store,
  now,
  tell: async (note, trouble) => {
    world.told.push(`${note.giverId}:${trouble}`)
    return true
  },
})

const TABLES = [
  schema.giftNotes,
  schema.postRefusals,
  schema.printAddresses,
  schema.printOrders,
  schema.roomPostPeople,
  schema.roomGazetteHouseholds,
  schema.roomPhotos,
  schema.entitlements,
  schema.users,
]

export async function freshWorld(): Promise<void> {
  for (const table of TABLES) await db.delete(table)
  Object.assign(world, {
    members: [
      { id: 'ann', name: 'Ann' },
      { id: 'bob', name: 'Bob' },
      { id: 'rose', name: 'Mom' },
    ],
    closed: false,
    files: new Map(),
    jobs: [],
    told: [],
    refuse: null,
    cancel: true,
    state: 'printing',
  })
  for (const id of ['ann', 'bob', 'rose']) {
    await db
      .insert(schema.users)
      .values({ id, email: `${id}@example.com`, name: id, createdAt: after(-90 * DAY) })
  }
  clearRoomFamiliesForTest()
  registerRoomFamilies({
    membership: async (_db, userId, familyId) =>
      familyId === LEES && world.members.some((one) => one.id === userId)
        ? { id: LEES, name: 'The Lees', closed: world.closed, organiser: userId === 'ann' }
        : null,
    list: async () => [],
    members: async (_db, familyId) => (familyId === LEES ? world.members : []),
    start: async () => ({ status: 'unavailable' }),
  })
}

/** Someone's address: their own, or one `typedBy` someone for them. */
export const live = (userId: string, line1: string, typedBy: string | null = null) =>
  db.insert(schema.printAddresses).values({ userId, kind: 'return', ...street(line1), typedBy })

/** `paidBy` pays for the gazette for `forUser`. */
export async function pay(
  forUser: string,
  paidBy = 'ann',
  over: Partial<typeof schema.entitlements.$inferInsert> = {},
  id = `house-${forUser}`,
): Promise<void> {
  await db.insert(schema.roomGazetteHouseholds).values({
    id,
    familyId: LEES,
    forUser,
    paidBy,
    billingRef: `sub_${id}`,
    plan: 'monthly',
    recipient: '',
    line1: '',
    city: '',
    region: '',
    postalCode: '',
    country: '',
  } as typeof schema.roomGazetteHouseholds.$inferInsert)
  await db.insert(schema.entitlements).values({
    userId: paidBy,
    billingRef: `sub_${id}`,
    status: 'active',
    currentPeriodEnd: after(30 * DAY),
    ...over,
  } as typeof schema.entitlements.$inferInsert)
}

export const WORDS = {
  greeting: 'Dear Mom',
  words: 'Look in the post.',
  signed: 'Ann',
  photoId: null,
}

/** A note written, its pages made and read, and approved. */
export async function approved(
  recipientId = 'rose',
  giverId = 'ann',
  over: { photoId?: string | null; arriveBy?: string | null; now?: Date } = {},
) {
  const who = { giverId, familyId: LEES, recipientId }
  await writeGiftNote(db, store, who, { ...WORDS, photoId: over.photoId ?? null })
  const key = `print/${LEES}/gift-${giverId}-${recipientId}.pdf`
  world.files.set(key, new Uint8Array([1, 2, 3]))
  await db
    .update(schema.giftNotes)
    .set({ proofKey: key, readAt: NOW })
    .where(
      and(eq(schema.giftNotes.giverId, giverId), eq(schema.giftNotes.recipientId, recipientId)),
    )
  const note = (await findGiftNote(db, giverId, LEES, recipientId))!
  await approveGiftNote(db, note, over.arriveBy ?? null, over.now ?? after(-DAY))
  return (await findGiftNote(db, giverId, LEES, recipientId))!
}

export const noteTo = (recipientId = 'rose', giverId = 'ann') =>
  findGiftNote(db, giverId, LEES, recipientId)

export { schema }
