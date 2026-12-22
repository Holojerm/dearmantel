// The gazette by post against a real D1: a household is a member of the
// family, kept when its checkout is paid; only the person who pays sees it;
// the room's entitlement follows billing's row; and a household goes when it
// is no longer needed. Addresses are each person's own, in layers/print: the
// room holds none, and tells anyone but their owner only the state.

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
import {
  GAZETTE_LEFT,
  gazetteAddressStates,
  gazetteRecipientOf,
  registerGazetteAddressBook,
} from '../server/utils/room-gazette-addresses'
import {
  GAZETTE_FAMILY_KEY,
  GAZETTE_FOR_KEY,
  gazetteCheckoutCompleted,
} from '../server/utils/room-gazette-checkout'
import { clearGazettePlansForTest, gazettePlans } from '../server/utils/room-gazette-plans'
import {
  familyGazetteHouseholds,
  gazetteHouseholdsPaidBy,
  gazetteRecipients,
  purgeGazetteHouseholds,
  recordGazetteHousehold,
  roomPhotoCapLifted,
  runningGazetteRecipients,
} from '../server/utils/room-gazette-post'
import {
  GAZETTE_HOUSEHOLD_KEPT_DAYS,
  gazetteAddressNote,
  gazettePrice,
} from '../shared/utils/room-gazette-post'

const db = drizzle(env.DB, { schema })
const { users, entitlements, roomGazetteHouseholds } = schema

const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
const STONES = 'bbbbbbbb-0000-4000-8000-000000000002'
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-05T12:00:00Z')
const household = (billingRef: string, paidBy = 'ann', familyId = LEES, forUser = 'rose') =>
  recordGazetteHousehold(db, { familyId, paidBy, forUser, billingRef })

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
  for (const id of ['ann', 'bob', 'rose']) {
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
  it('keeps the member it is for once a subscription, holds no address, and the first stands', async () => {
    expect(await household('sub_1')).toBe('recorded')
    expect(await household('sub_1', 'ann', LEES, 'bob')).toBe('exists')
    const rows = await db.select().from(roomGazetteHouseholds)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      familyId: LEES,
      paidBy: 'ann',
      forUser: 'rose',
      recipient: '',
      line1: '',
      line2: null,
      city: '',
      region: null,
      postalCode: '',
      country: '',
    })
  })

  it('counts a member as getting it until their household ends, and as posted to while it runs', async () => {
    await household('sub_new')
    await household('sub_bob', 'ann', LEES, 'bob')
    await household('sub_over', 'ann', LEES, 'ann')
    await household('sub_away', 'ann', STONES, 'ann')
    await subscription('sub_bob', 'active')
    await subscription('sub_over', 'canceled')
    await subscription('sub_away', 'active')
    // Rose's is paid and not yet running: she gets it, and is not posted to yet.
    expect((await gazetteRecipients(db, LEES)).toSorted()).toEqual(['bob', 'rose'])
    expect(await runningGazetteRecipients(db, LEES)).toEqual(['bob'])
    expect(await runningGazetteRecipients(db, STONES)).toEqual(['ann'])
  })

  // A month's gazette is posted in the next month, by when it may have run out.
  it.each([
    ['ran out in the month after', 'canceled', '2027-04-10', '2027-04-10', true],
    ['ran out as the month did', 'canceled', '2027-04-01', '2027-04-01', true],
    ['ran out in the middle of the month', 'canceled', '2027-03-20', '2027-03-20', false],
    ['was refunded or ended early', 'canceled', '2027-04-10', '2027-03-25', false],
    ['never paid', 'unpaid', '2027-04-10', '2027-04-10', false],
    ['still runs', 'active', '2027-05-10', '2027-04-10', true],
  ])('is posted March, or not, when it %s', async (_, status, end, changed, posted) => {
    await household('sub_1')
    await subscription('sub_1', status, {
      currentPeriodEnd: new Date(end),
      updatedAt: new Date(changed),
    })
    expect(await runningGazetteRecipients(db, LEES, '2027-03')).toEqual(posted ? ['rose'] : [])
    expect(await familyGazetteHouseholds(db, LEES, '2027-03')).toBe(posted ? 1 : 0)
    // April was not paid for, whatever March was, unless it still runs.
    expect(await familyGazetteHouseholds(db, LEES, '2027-04')).toBe(status === 'active' ? 1 : 0)
    expect(await familyGazetteHouseholds(db, LEES)).toBe(status === 'active' ? 1 : 0)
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
    metadata: { userId: 'ann', [GAZETTE_FAMILY_KEY]: LEES, [GAZETTE_FOR_KEY]: 'rose' },
    shipping: null,
    ...over,
  })

  it('for a family’s gazette keeps the household for the member it names, once', async () => {
    expect(await gazetteCheckoutCompleted(db, checkout())).toBe('recorded')
    expect(await gazetteCheckoutCompleted(db, checkout())).toBe('exists')
    expect(await db.select().from(roomGazetteHouseholds)).toMatchObject([
      { paidBy: 'ann', forUser: 'rose', line1: '' },
    ])
  })

  it('takes a checkout begun before households were members as its payer’s own', async () => {
    const before = checkout({ metadata: { userId: 'ann', [GAZETTE_FAMILY_KEY]: LEES } })
    expect(await gazetteCheckoutCompleted(db, before)).toBe('recorded')
    expect(await db.select().from(roomGazetteHouseholds)).toMatchObject([{ forUser: 'ann' }])
  })

  it('for anything else, another app’s sale included, is left alone', async () => {
    expect(await gazetteCheckoutCompleted(db, checkout({ metadata: { userId: 'ann' } }))).toBe(
      'not-ours',
    )
    expect(await db.select().from(roomGazetteHouseholds)).toHaveLength(0)
  })

  it('is refused for a family its payer is not in', async () => {
    const stranger = checkout({ metadata: { userId: 'ann', [GAZETTE_FAMILY_KEY]: STONES } })
    await expect(gazetteCheckoutCompleted(db, stranger)).rejects.toThrow('not in')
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

describe('who a household is for, as anyone but that person sees them', () => {
  const names = new Map([
    ['ann', 'Ann'],
    ['rose', 'Mom'],
  ])

  it('is a name and a state, never an address', () => {
    const states = new Map([['rose', 'OH']])
    const mom = gazetteRecipientOf('rose', names, states)
    expect(mom).toEqual({ id: 'rose', name: 'Mom', addressState: 'OH' })
    expect(`${mom.name}: ${gazetteAddressNote(mom.addressState)}`).toBe(
      'Mom: address on file, Ohio',
    )
    expect(gazetteAddressNote(gazetteRecipientOf('ann', names, states).addressState)).toBe(
      'no address on file',
    )
  })

  it('names nobody, and no state, once they have left the family or Dear Mantel', () => {
    const states = new Map([['sam', 'OH']])
    for (const gone of ['sam', null]) {
      expect(gazetteRecipientOf(gone, names, states)).toEqual({
        id: gone,
        name: GAZETTE_LEFT,
        addressState: null,
      })
    }
  })

  it('reads states through the address book print registers', async () => {
    const asked: string[][] = []
    registerGazetteAddressBook({
      states: async (_db, ids) => {
        asked.push(ids)
        return new Map([['rose', 'OH']])
      },
      own: async () => null,
      typed: async () => new Map(),
      shared: async () => false,
      mayPost: async () => true,
      knownTo: async () => false,
    })
    expect(await gazetteAddressStates(db, ['rose', 'ann'])).toEqual(new Map([['rose', 'OH']]))
    expect(await gazetteAddressStates(db, [])).toEqual(new Map())
    expect(asked).toEqual([['rose', 'ann']])
  })
})

describe('how long a household is kept', () => {
  const old = new Date(NOW - (GAZETTE_HOUSEHOLD_KEPT_DAYS + 1) * DAY)
  const recent = new Date(NOW - (GAZETTE_HOUSEHOLD_KEPT_DAYS - 1) * DAY)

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
    expect(await contributor?.exportSection?.(db, 'ann')).toEqual([
      {
        id: expect.any(String),
        familyId: LEES,
        forUser: 'rose',
        plan: null,
        createdAt: expect.any(String),
      },
    ])
    const statements = contributor?.deletionStatements?.(db, 'ann') ?? []
    await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])
    const left = await db.select().from(roomGazetteHouseholds)
    expect(left.map((row) => row.paidBy)).toEqual(['bob'])
  })

  it('stays when the member it is for deletes their account, naming nobody, for the payer to cancel', async () => {
    registerRoomExtensions({ remove: async () => {} })
    await household('sub_ann')
    const contributor = getAccountContributors().find((c) => c.key === 'roomGazetteHouseholds')
    const statements = contributor?.deletionStatements?.(db, 'rose') ?? []
    await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])
    expect(await db.select().from(roomGazetteHouseholds)).toMatchObject([
      { paidBy: 'ann', forUser: null },
    ])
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
