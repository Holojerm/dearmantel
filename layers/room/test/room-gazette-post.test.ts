// The gazette by post against a real D1: a household is kept when its checkout
// is paid, only the person who pays sees it, the room's entitlement follows
// billing's row, and the address goes when it is no longer needed.

import { env } from 'cloudflare:test'
import type { BatchItem } from 'drizzle-orm/batch'
import { drizzle } from 'drizzle-orm/d1'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import * as schema from '~~/server/db/schema'
import {
  clearExtensionsForTest,
  getAccountContributors,
  getPurgeContributors,
} from '#server/utils/extensions'
import type { CompletedCheckout } from '#layers/billing/server/utils/checkout-completed'

import { registerRoomExtensions } from '../server/utils/room-extensions'
import { clearRoomFamiliesForTest, registerRoomFamilies } from '../server/utils/room-families'
import { GAZETTE_FAMILY_KEY, gazetteCheckoutCompleted } from '../server/utils/room-gazette-checkout'
import { clearGazettePlansForTest, gazettePlans } from '../server/utils/room-gazette-plans'
import {
  gazetteHouseholdsPaidBy,
  purgeGazetteHouseholds,
  recordGazetteHousehold,
  roomPhotoCapLifted,
} from '../server/utils/room-gazette-post'
import { GAZETTE_ADDRESS_KEPT_DAYS, gazettePrice } from '../shared/utils/room-gazette-post'

const db = drizzle(env.DB, { schema })
const { users, entitlements, roomGazetteHouseholds } = schema

const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
const STONES = 'bbbbbbbb-0000-4000-8000-000000000002'
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-05T12:00:00Z')
const shipping = {
  name: 'Rose Lee',
  line1: '1 Example Street',
  line2: null,
  city: 'Springfield',
  state: 'NY',
  postalCode: '10001',
  country: 'US',
}

const household = (billingRef: string, paidBy = 'ann', familyId = LEES) =>
  recordGazetteHousehold(db, { familyId, paidBy, billingRef, shipping })

async function subscription(
  billingRef: string,
  status: string,
  over: Partial<typeof entitlements.$inferInsert> = {},
) {
  await db.insert(entitlements).values({
    userId: 'ann',
    billingRef,
    status,
    currentPeriodEnd: new Date(NOW + 30 * DAY),
    ...over,
  })
}

beforeEach(async () => {
  await db.delete(roomGazetteHouseholds)
  await db.delete(entitlements)
  await db.delete(users)
  for (const id of ['ann', 'bob']) {
    await db.insert(users).values({ id, email: `${id}@example.com`, name: `${id} name` })
  }
  registerRoomFamilies({
    membership: async (_db, userId, familyId) =>
      familyId === LEES && ['ann', 'bob'].includes(userId)
        ? { id: LEES, name: 'The Lees', closed: false, organiser: userId === 'ann' }
        : null,
    list: async () => [],
    members: async () => [],
    start: async () => ({ status: 'unavailable' }),
  })
})
afterEach(() => {
  clearRoomFamiliesForTest()
  clearExtensionsForTest()
  clearGazettePlansForTest()
})

describe('keeping a household', () => {
  it('keeps the address once for a subscription, and the first one stands', async () => {
    expect(await household('sub_1')).toBe('recorded')
    expect(
      await recordGazetteHousehold(db, {
        familyId: LEES,
        paidBy: 'ann',
        billingRef: 'sub_1',
        shipping: { ...shipping, line1: '2 Other Road' },
      }),
    ).toBe('exists')
    const rows = await db.select().from(roomGazetteHouseholds)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      familyId: LEES,
      paidBy: 'ann',
      recipient: 'Rose Lee',
      line1: '1 Example Street',
      region: 'NY',
      postalCode: '10001',
    })
  })

  it('refuses half an address, which nothing could be posted to', async () => {
    expect(
      await recordGazetteHousehold(db, {
        familyId: LEES,
        paidBy: 'ann',
        billingRef: 'sub_2',
        shipping: { ...shipping, postalCode: null },
      }),
    ).toBe('incomplete')
    expect(await db.select().from(roomGazetteHouseholds)).toHaveLength(0)
  })
})

describe('a paid checkout', () => {
  const checkout = (over: Partial<CompletedCheckout> = {}): CompletedCheckout => ({
    sessionId: 'cs_1',
    mode: 'subscription',
    paid: true,
    userId: 'ann',
    customerId: 'cus_1',
    subscriptionId: 'sub_1',
    paymentIntentId: null,
    metadata: { userId: 'ann', [GAZETTE_FAMILY_KEY]: LEES },
    shipping,
    ...over,
  })

  it('for a family’s gazette keeps the household, once', async () => {
    expect(await gazetteCheckoutCompleted(db, checkout())).toBe('recorded')
    expect(await gazetteCheckoutCompleted(db, checkout())).toBe('exists')
  })

  it('for anything else, another app’s sale included, is left alone', async () => {
    expect(await gazetteCheckoutCompleted(db, checkout({ metadata: { userId: 'ann' } }))).toBe(
      'not-ours',
    )
    expect(await db.select().from(roomGazetteHouseholds)).toHaveLength(0)
  })

  it('is refused for a family its payer is not in, or with no address, without naming one', async () => {
    const stranger = checkout({ metadata: { userId: 'ann', [GAZETTE_FAMILY_KEY]: STONES } })
    await expect(gazetteCheckoutCompleted(db, stranger)).rejects.toThrow('not in')
    await expect(gazetteCheckoutCompleted(db, checkout({ shipping: null }))).rejects.toThrow(
      'without an address',
    )
    const half = gazetteCheckoutCompleted(db, checkout({ shipping: { ...shipping, city: null } }))
    await expect(half).rejects.toThrow('half an address')
    await expect(half).rejects.not.toThrow('Example Street')
    expect(await db.select().from(roomGazetteHouseholds)).toHaveLength(0)
  })
})

describe('what the person who pays sees', () => {
  it('is their own households only, with the state billing holds', async () => {
    await household('sub_run')
    await household('sub_once')
    await household('sub_new')
    await household('sub_late')
    await household('sub_bob', 'bob')
    await subscription('sub_run', 'active')
    await subscription('sub_once', 'active', { scheduledChangeAction: 'cancel' })
    await subscription('sub_late', 'past_due')

    // Made in the same second, so the order among them is not the point here.
    const order = ['sub_run', 'sub_once', 'sub_new', 'sub_late']
    const mine = (await gazetteHouseholdsPaidBy(db, LEES, 'ann')).toSorted(
      (a, b) => order.indexOf(a.billingRef) - order.indexOf(b.billingRef),
    )
    expect(mine.map((h) => [h.billingRef, h.state, h.renews])).toEqual([
      ['sub_run', 'running', true],
      ['sub_once', 'running', false],
      ['sub_new', 'starting', true],
      ['sub_late', 'late', true],
    ])
    expect(mine[0]?.until).toBe(new Date(NOW + 30 * DAY).toISOString())
    expect(mine[2]?.until).toBeNull()
    expect((await gazetteHouseholdsPaidBy(db, LEES, 'bob')).map((h) => h.billingRef)).toEqual([
      'sub_bob',
    ])
    expect(await gazetteHouseholdsPaidBy(db, STONES, 'ann')).toEqual([])
  })
})

describe('the room’s entitlement', () => {
  it('is lifted while any household of the family has a running subscription', async () => {
    expect(await roomPhotoCapLifted(db, LEES)).toBe(false)
    await household('sub_1', 'bob')
    expect(await roomPhotoCapLifted(db, LEES)).toBe(false)
    await subscription('sub_1', 'active', { userId: 'bob' })
    expect(await roomPhotoCapLifted(db, LEES)).toBe(true)
    expect(await roomPhotoCapLifted(db, STONES)).toBe(false)
  })

  it('stays lifted to the paid day when renewal is off, and drops when it ends or fails', async () => {
    await household('sub_1')
    await subscription('sub_1', 'active', { scheduledChangeAction: 'cancel' })
    expect(await roomPhotoCapLifted(db, LEES)).toBe(true)
    for (const status of ['canceled', 'past_due', 'refunded', 'chargeback']) {
      await db.update(entitlements).set({ status })
      expect(await roomPhotoCapLifted(db, LEES), status).toBe(false)
    }
  })
})

describe('how long an address is kept', () => {
  const old = new Date(NOW - (GAZETTE_ADDRESS_KEPT_DAYS + 1) * DAY)
  const recent = new Date(NOW - (GAZETTE_ADDRESS_KEPT_DAYS - 1) * DAY)

  it('is deleted some weeks after the subscription ends, and not before', async () => {
    for (const ref of ['sub_running', 'sub_ended_old', 'sub_ended_recent', 'sub_refunded_old']) {
      await household(ref)
    }
    await subscription('sub_running', 'active', { updatedAt: old })
    await subscription('sub_ended_old', 'canceled', { updatedAt: old })
    await subscription('sub_ended_recent', 'canceled', { updatedAt: recent })
    await subscription('sub_refunded_old', 'refunded', { updatedAt: old })

    expect(await purgeGazetteHouseholds(db, { now: NOW })).toEqual({ count: 2, truncated: false })
    const left = await db.select().from(roomGazetteHouseholds)
    expect(left.map((row) => row.billingRef).toSorted()).toEqual([
      'sub_ended_recent',
      'sub_running',
    ])
  })

  it('is deleted when no subscription ever came for it', async () => {
    await household('sub_never')
    await db.update(roomGazetteHouseholds).set({ createdAt: old })
    await household('sub_just_paid')
    expect((await purgeGazetteHouseholds(db, { now: NOW })).count).toBe(1)
    const left = await db.select().from(roomGazetteHouseholds)
    expect(left.map((row) => row.billingRef)).toEqual(['sub_just_paid'])
  })

  it('is swept by the nightly purge, and leaves with the account of whoever pays', async () => {
    registerRoomExtensions({ remove: async () => {} })
    expect(getPurgeContributors().map((c) => c.key)).toContain('roomGazetteHouseholds')

    await household('sub_ann')
    await household('sub_bob', 'bob')
    const contributor = getAccountContributors().find((c) => c.key === 'roomGazetteHouseholds')
    expect(await contributor?.exportSection?.(db, 'ann')).toMatchObject([
      { familyId: LEES, recipient: 'Rose Lee', line1: '1 Example Street', country: 'US' },
    ])
    const statements = contributor?.deletionStatements?.(db, 'ann') ?? []
    await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])
    const left = await db.select().from(roomGazetteHouseholds)
    expect(left.map((row) => row.paidBy)).toEqual(['bob'])
  })
})

describe('what it costs', () => {
  const prices = { stripePriceMonthly: 'price_m', stripePriceYearly: 'price_y' }
  const price = (id: string, interval: 'month' | 'year' | null, over = {}) => ({
    id,
    currency: 'usd',
    unitAmount: id === 'price_m' ? 1000 : 10050,
    interval,
    active: true,
    ...over,
  })

  it('is what Stripe says, asked once and remembered for a while', async () => {
    let asked = 0
    const fetchPrice = async ({ priceId }: { priceId: string }) => {
      asked += 1
      return price(priceId, priceId === 'price_m' ? 'month' : 'year')
    }
    const deps = { secretKey: 'sk_test_x', prices, fetchPrice, now: NOW }
    const plans = await gazettePlans(deps)
    expect(plans).toEqual([
      { id: 'monthly', amount: 1000, currency: 'usd' },
      { id: 'yearly', amount: 10050, currency: 'usd' },
    ])
    expect(plans.map(gazettePrice)).toEqual(['$10', '$100.50'])
    await gazettePlans({ ...deps, now: NOW + 60_000 })
    expect(asked).toBe(2)
  })

  it('offers nothing with no key, no price ids, a price Stripe will not show, or the wrong interval', async () => {
    const fetchPrice = async ({ priceId }: { priceId: string }) => {
      if (priceId === 'price_y') throw new Error('stripe down')
      return price(priceId, 'year')
    }
    expect(await gazettePlans({ secretKey: '', prices, fetchPrice })).toEqual([])
    expect(await gazettePlans({ secretKey: 'sk_test_x', prices: {}, fetchPrice })).toEqual([])
    expect(await gazettePlans({ secretKey: 'sk_test_x', prices, fetchPrice })).toEqual([])
  })
})
