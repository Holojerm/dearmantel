// Someone who posts without paying (an admin or someone on the list) types the
// address of a relative who has none, from the posting page, sees and corrects
// it until the relative saves their own, and learns nothing about any other.
// The payer's own rule is covered in print-orders.test.ts.

import { env } from 'cloudflare:test'
import { drizzle } from 'drizzle-orm/d1'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  clearRoomFamiliesForTest,
  registerRoomFamilies,
} from '#layers/room/server/utils/room-families'
import * as schema from '~~/server/db/schema'

import {
  findAddress,
  saveAddressFor,
  saveOwnAddress,
  typedAddresses,
} from '../server/utils/print-addresses'
import type { PrintProvider } from '../server/utils/print-provider'
import { postRecipients } from '../server/utils/print-recipients'
import type { PostalAddress } from '../shared/utils/print-types'

const db = drizzle(env.DB, { schema })
const { users, printAddresses, printOrders, entitlements, roomGazetteHouseholds } = schema

const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
const rose: PostalAddress = {
  name: 'Rose Lee',
  line1: '2418 N Burling St',
  line2: null,
  city: 'Chicago',
  state: 'IL',
  zip: '60614',
}
const elsewhere: PostalAddress = { ...rose, line1: '1 Other St', city: 'Columbus', state: 'OH' }

const provider: PrintProvider = {
  name: 'lob',
  mode: 'test',
  verifyAddress: async (address) => ({ status: 'deliverable', address }),
  createOrder: async () => {
    throw new Error('not here')
  },
  getOrder: async () => {
    throw new Error('not here')
  },
  cancelOrder: async () => false,
}

/** Ann and Bob post without paying; Carol is an ordinary member. Nobody pays. */
const ANN = { familyId: LEES, userId: 'ann', open: true }
const BOB = { familyId: LEES, userId: 'bob', open: true }
const CAROL = { familyId: LEES, userId: 'carol' }

const typingOf = async (posterId: string, memberId: string) =>
  (await postRecipients(db, LEES, '2027-03', true, posterId)).find((one) => one.id === memberId)
    ?.typing

beforeEach(async () => {
  clearRoomFamiliesForTest()
  registerRoomFamilies({
    family: async () => null,
    familiesOf: async () => [],
    members: async (_db, familyId) =>
      familyId === LEES
        ? [
            { id: 'ann', name: 'Ann' },
            { id: 'bob', name: 'Bob' },
            { id: 'carol', name: 'Carol' },
            { id: 'rose', name: 'Gran' },
          ]
        : [],
    start: async () => ({ status: 'unavailable' }),
  })
  await db.delete(printOrders)
  await db.delete(printAddresses)
  await db.delete(roomGazetteHouseholds)
  await db.delete(entitlements)
  await db.delete(users)
  await db
    .insert(users)
    .values(
      ['ann', 'bob', 'carol', 'rose'].map((id) => ({ id, email: `${id}@example.com`, name: id })),
    )
})

describe('someone who posts without paying, typing a relative’s address', () => {
  it('is offered to them for each member with none, never for themself', async () => {
    const people = await postRecipients(db, LEES, '2027-03', true, 'ann')
    expect(people.find((one) => one.id === 'ann')?.typing).toBeUndefined()
    expect(people.filter((one) => one.typing).map((one) => one.id)).toEqual([
      'bob',
      'carol',
      'rose',
    ])
    // Not without a poster, and not for a family that pays.
    expect((await postRecipients(db, LEES, '2027-03', true)).some((one) => one.typing)).toBe(false)
    expect(await postRecipients(db, LEES, '2027-03', false, 'ann')).toEqual([])
  })

  it('types the first address, which then shows its state and comes back whole to them alone', async () => {
    expect(await saveAddressFor(db, provider, ANN, 'rose', rose)).toEqual({
      status: 'saved',
      state: 'IL',
    })
    expect(await findAddress(db, 'rose')).toMatchObject({ ...rose, typedBy: 'ann' })
    const gran = (await postRecipients(db, LEES, '2027-03', true, 'ann')).find(
      (one) => one.id === 'rose',
    )
    expect(gran).toMatchObject({ addressState: 'IL', typing: { address: rose } })
    // Bob is told the state, and is not offered it.
    expect(await typingOf('bob', 'rose')).toBeUndefined()
    expect(JSON.stringify(await postRecipients(db, LEES, '2027-03', true, 'bob'))).not.toContain(
      rose.line1,
    )
  })

  it('corrects the address they typed, as often as they like', async () => {
    await saveAddressFor(db, provider, ANN, 'rose', rose)
    expect(await saveAddressFor(db, provider, ANN, 'rose', elsewhere)).toEqual({
      status: 'saved',
      state: 'OH',
    })
    expect(await typingOf('ann', 'rose')).toMatchObject({ address: elsewhere })
    expect(await db.$count(printAddresses)).toBe(1)
  })

  it('is refused, and shown nothing, once the member saves their own', async () => {
    await saveAddressFor(db, provider, ANN, 'rose', rose)
    await saveOwnAddress(db, provider, 'rose', rose)
    expect(await typingOf('ann', 'rose')).toBeUndefined()
    expect(await saveAddressFor(db, provider, ANN, 'rose', elsewhere)).toEqual({
      status: 'has-one',
    })
    expect(await findAddress(db, 'rose')).toMatchObject({ ...rose, typedBy: null })
  })

  it('refuses another who posts without paying, and an ordinary member, and tells them nothing', async () => {
    await saveAddressFor(db, provider, ANN, 'rose', rose)
    for (const other of [BOB, CAROL]) {
      expect(await saveAddressFor(db, provider, other, 'rose', elsewhere)).toEqual({
        status: 'has-one',
      })
      expect(await typedAddresses(db, other)).toEqual(new Map())
    }
    expect(await typingOf('bob', 'rose')).toBeUndefined()
    // Once the list no longer holds her, Ann is an ordinary member too.
    expect(await saveAddressFor(db, provider, { ...ANN, open: false }, 'rose', elsewhere)).toEqual({
      status: 'has-one',
    })
    expect(await postRecipients(db, LEES, '2027-03', false, 'ann')).toEqual([])
    expect(await findAddress(db, 'rose')).toMatchObject({ ...rose, typedBy: 'ann' })
  })
})
