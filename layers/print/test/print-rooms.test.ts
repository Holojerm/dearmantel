// Which rooms the page that posts for every room is told about: the ones a
// person is in and may post from, by the same count as a room's own page.

import { env } from 'cloudflare:test'
import { drizzle } from 'drizzle-orm/d1'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  clearRoomFamiliesForTest,
  registerRoomFamilies,
} from '#layers/room/server/utils/room-families'
import { recordGazetteHousehold } from '#layers/room/server/utils/room-gazette-post'
import type { RoomFamily } from '#layers/room/shared/utils/room-types'
import * as schema from '~~/server/db/schema'

import { postableRooms } from '../server/utils/print-rooms'

const db = drizzle(env.DB, { schema })
const { users, entitlements, roomGazetteHouseholds } = schema

const family = (id: string, name: string, closed = false): RoomFamily => ({
  id,
  name,
  closed,
  organiser: false,
})
const LEES = family('aaaaaaaa-0000-4000-8000-000000000001', 'The Lees')
const STONES = family('bbbbbbbb-0000-4000-8000-000000000002', 'The Stones')
const PARKS = family('cccccccc-0000-4000-8000-000000000003', 'The Parks')

const IN: Record<string, RoomFamily[]> = {
  ann: [LEES, STONES, PARKS],
  bob: [LEES],
  root: [STONES, PARKS],
}

async function pays(billingRef: string, familyId: string, status = 'active') {
  await db.insert(entitlements).values({ userId: 'bob', billingRef, status })
  await recordGazetteHousehold(db, {
    familyId,
    paidBy: 'bob',
    billingRef,
    shipping: {
      name: 'Rose Lee',
      line1: '2418 N Burling St',
      line2: null,
      city: 'Chicago',
      state: 'IL',
      postalCode: '60614',
      country: 'US',
    },
  })
}

const rooms = (id: string, allow: string[] = []) =>
  postableRooms(db, { id, email: `${id}@example.com` }, allow)

beforeEach(async () => {
  await db.delete(roomGazetteHouseholds)
  await db.delete(entitlements)
  await db.delete(users)
  await db.insert(users).values([
    { id: 'ann', email: 'ann@example.com', name: 'Ann' },
    { id: 'bob', email: 'bob@example.com', name: 'Bob' },
    { id: 'root', email: 'root@example.com', name: 'Root', role: 'admin' },
  ])
  registerRoomFamilies({
    membership: async () => null,
    list: async (_db, userId) => IN[userId] ?? [],
    members: async () => [],
    start: async () => ({ status: 'unavailable' }),
  })
})
afterEach(clearRoomFamiliesForTest)

describe('the rooms a person may post from', () => {
  it('is none until a family of theirs pays, then only the families that do', async () => {
    expect(await rooms('ann')).toEqual([])
    await pays('sub_1', LEES.id)
    await pays('sub_2', PARKS.id)
    // One that ended buys nothing.
    await pays('sub_3', STONES.id, 'canceled')
    expect(await rooms('ann')).toEqual([
      { id: LEES.id, name: 'The Lees' },
      { id: PARKS.id, name: 'The Parks' },
    ])
    // Whoever pays, every member of the family may post; a family she is not in is not hers.
    expect(await rooms('bob')).toEqual([{ id: LEES.id, name: 'The Lees' }])
    expect(await rooms('nobody')).toEqual([])
  })

  it('is every room they are in for an admin or someone on the list, and no room they are not in', async () => {
    expect(await rooms('root')).toEqual([
      { id: STONES.id, name: 'The Stones' },
      { id: PARKS.id, name: 'The Parks' },
    ])
    expect((await rooms('ann', ['ann@example.com'])).map((room) => room.name)).toEqual([
      'The Lees',
      'The Stones',
      'The Parks',
    ])
    expect(await rooms('bob', ['ann@example.com'])).toEqual([])
  })
})
