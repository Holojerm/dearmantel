// The two things added to the gazette by post on 2026-12-05, against a real D1:
// which of a plan's two prices a household is charged, and the one email before
// a yearly subscription renews.

import { env } from 'cloudflare:test'
import { drizzle } from 'drizzle-orm/d1'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import * as schema from '~~/server/db/schema'
import type { CompletedCheckout } from '#layers/billing/server/utils/checkout-completed'
import { priceCatalogue } from '#layers/billing/server/utils/stripe-prices'

import { clearRoomFamiliesForTest, registerRoomFamilies } from '../server/utils/room-families'
import {
  GAZETTE_FAMILY_KEY,
  GAZETTE_PLAN_KEY,
  GAZETTE_PRICE_KEY,
  gazetteCheckoutCompleted,
} from '../server/utils/room-gazette-checkout'
import {
  clearGazettePlansForTest,
  gazetteOffer,
  gazettePriceId,
} from '../server/utils/room-gazette-plans'
import { gazetteFurtherHousehold, recordGazetteHousehold } from '../server/utils/room-gazette-post'
import {
  dueGazetteRenewals,
  remindGazetteRenewals,
  type GazetteRenewalNotice,
} from '../server/utils/room-gazette-renewal'
import { GAZETTE_RENEWAL_NOTICE_DAYS } from '../shared/utils/room-gazette-post'

const db = drizzle(env.DB, { schema })
const { users, entitlements, roomGazetteHouseholds } = schema

const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
const STONES = 'bbbbbbbb-0000-4000-8000-000000000002'
const DAY = 24 * 60 * 60 * 1000
const NOW = Date.parse('2026-12-05T04:00:00Z')
const shipping = {
  name: 'Rose Lee',
  line1: '1 Example Street',
  line2: null,
  city: 'Springfield',
  state: 'NY',
  postalCode: '10001',
  country: 'US',
}
const prices = {
  stripePriceMonthly: 'price_m',
  stripePriceYearly: 'price_y',
  stripePriceMonthlyFurther: 'price_m2',
  stripePriceYearlyFurther: 'price_y2',
}
const AMOUNT: Record<string, number> = {
  price_m: 900,
  price_y: 9000,
  price_m2: 500,
  price_y2: 5000,
}
const fetchPrice = async ({ priceId }: { priceId: string }) => ({
  id: priceId,
  currency: 'usd',
  unitAmount: AMOUNT[priceId] ?? null,
  interval: priceId.startsWith('price_m') ? ('month' as const) : ('year' as const),
  active: true,
})

const household = (
  billingRef: string,
  over: Partial<Parameters<typeof recordGazetteHousehold>[1]> = {},
) =>
  recordGazetteHousehold(db, {
    familyId: LEES,
    paidBy: 'ann',
    billingRef,
    shipping,
    plan: 'yearly',
    priceId: 'price_y',
    ...over,
  })

const subscription = (
  billingRef: string,
  status: string,
  over: Partial<typeof entitlements.$inferInsert> = {},
) =>
  db.insert(entitlements).values({
    userId: 'ann',
    billingRef,
    status,
    currentPeriodEnd: new Date(NOW + 10 * DAY),
    ...over,
  })

beforeEach(async () => {
  await db.delete(roomGazetteHouseholds)
  await db.delete(entitlements)
  await db.delete(users)
  for (const id of ['ann', 'bob']) {
    await db.insert(users).values({ id, email: `${id}@example.com`, name: `${id} name` })
  }
  registerRoomFamilies({
    membership: async (_db, userId, familyId) =>
      [LEES, STONES].includes(familyId) && ['ann', 'bob'].includes(userId)
        ? { id: familyId, name: 'The Lees', closed: false, organiser: userId === 'ann' }
        : null,
    list: async () => [],
    members: async () => [],
    start: async () => ({ status: 'unavailable' }),
  })
})
afterEach(() => {
  clearRoomFamiliesForTest()
  clearGazettePlansForTest()
})

describe('which price a household is charged', () => {
  // What the checkout route does: ask who is paying and for which family.
  const priceFor = async (plan: 'monthly' | 'yearly', familyId = LEES, userId = 'ann') =>
    gazettePriceId(prices, plan, (await gazetteFurtherHousehold(db, familyId, userId)).further)

  it('is the plain one for the first household of a family', async () => {
    expect(await priceFor('monthly')).toBe('price_m')
    expect(await priceFor('yearly')).toBe('price_y')
  })

  it('is the lower one once a household of the family is running, whoever pays for it', async () => {
    await household('sub_first', { paidBy: 'bob' })
    await subscription('sub_first', 'active', { userId: 'bob' })
    expect(await priceFor('monthly')).toBe('price_m2')
    expect(await priceFor('yearly')).toBe('price_y2')
    expect(await gazetteFurtherHousehold(db, LEES, 'ann')).toEqual({
      further: true,
      paysAlready: false,
    })
    // Another family is not this one, for someone who pays for nothing.
    expect(await priceFor('monthly', STONES)).toBe('price_m')
  })

  it('is the lower one for someone who already pays for a running household in another family', async () => {
    await household('sub_lees')
    await subscription('sub_lees', 'active')
    expect(await priceFor('monthly', STONES)).toBe('price_m2')
    expect(await priceFor('yearly', STONES)).toBe('price_y2')
    expect(await gazetteFurtherHousehold(db, STONES, 'ann')).toEqual({
      further: true,
      paysAlready: true,
    })
    // What one person pays for lowers nobody else's price in another family.
    expect(await priceFor('monthly', STONES, 'bob')).toBe('price_m')
    expect(await gazetteFurtherHousehold(db, STONES, 'bob')).toEqual({
      further: false,
      paysAlready: false,
    })
  })

  it('is the plain one for someone whose household in another family is over, late or not started', async () => {
    await household('sub_lees')
    expect(await priceFor('monthly', STONES), 'starting').toBe('price_m')
    await subscription('sub_lees', 'past_due')
    expect(await priceFor('monthly', STONES), 'late').toBe('price_m')
    for (const status of ['canceled', 'refunded', 'chargeback']) {
      await db.update(entitlements).set({ status })
      expect(await priceFor('monthly', STONES), status).toBe('price_m')
      expect(await priceFor('yearly', STONES), status).toBe('price_y')
    }
  })

  it('is the plain one once, then the lower one, for a household in each of three families', async () => {
    const families = [LEES, STONES, 'cccccccc-0000-4000-8000-000000000003']
    const sold: (string | null)[] = []
    for (const [index, familyId] of families.entries()) {
      const priceId = await priceFor('monthly', familyId)
      sold.push(priceId)
      await household(`sub_${index}`, { familyId, plan: 'monthly', priceId })
      await subscription(`sub_${index}`, 'active')
    }
    expect(sold).toEqual(['price_m', 'price_m2', 'price_m2'])
  })

  it('still is while the first is paid up but will not renew', async () => {
    await household('sub_first')
    await subscription('sub_first', 'active', { scheduledChangeAction: 'cancel' })
    expect(await priceFor('yearly')).toBe('price_y2')
  })

  it('is the plain one again when no household is running: paid but not started, late, or over', async () => {
    await household('sub_first')
    expect(await priceFor('monthly'), 'starting').toBe('price_m')
    await subscription('sub_first', 'past_due')
    expect(await priceFor('monthly'), 'late').toBe('price_m')
    for (const status of ['canceled', 'refunded', 'chargeback']) {
      await db.update(entitlements).set({ status })
      expect(await priceFor('monthly'), status).toBe('price_m')
    }
  })

  it('is the plain one for a further household where no lower price is set', () => {
    const plain = { stripePriceMonthly: 'price_m', stripePriceYearly: 'price_y' }
    expect(gazettePriceId(plain, 'monthly', true)).toBe('price_m')
    expect(
      gazettePriceId({ ...plain, stripePriceMonthlyFurther: 'price_m2' }, 'yearly', true),
    ).toBe('price_y')
    expect(gazettePriceId({}, 'monthly', true)).toBeNull()
  })

  it('is one billing grants for: the lower prices are in its catalogue', () => {
    expect(Object.keys(priceCatalogue(prices)).toSorted()).toEqual([
      'price_m',
      'price_m2',
      'price_y',
      'price_y2',
    ])
  })

  it('is what the page shows, with the lower prices named for a first household', async () => {
    const deps = { secretKey: 'sk_test_x', prices, fetchPrice, now: NOW }
    expect(await gazetteOffer({ ...deps, further: false })).toEqual({
      plans: [
        { id: 'monthly', amount: 900, currency: 'usd' },
        { id: 'yearly', amount: 9000, currency: 'usd' },
      ],
      further: false,
      furtherPlans: [
        { id: 'monthly', amount: 500, currency: 'usd' },
        { id: 'yearly', amount: 5000, currency: 'usd' },
      ],
    })
    expect(await gazetteOffer({ ...deps, further: true })).toEqual({
      plans: [
        { id: 'monthly', amount: 500, currency: 'usd' },
        { id: 'yearly', amount: 5000, currency: 'usd' },
      ],
      further: true,
      furtherPlans: [],
    })
    // No lower prices set: a further household is shown, and pays, the plain ones.
    const plain = { stripePriceMonthly: 'price_m', stripePriceYearly: 'price_y' }
    expect(await gazetteOffer({ ...deps, prices: plain, further: true })).toMatchObject({
      plans: [{ amount: 900 }, { amount: 9000 }],
      further: false,
      furtherPlans: [],
    })
  })

  it('is kept with the household, as the checkout route sold it', async () => {
    const checkout: CompletedCheckout = {
      sessionId: 'cs_1',
      mode: 'subscription',
      paid: true,
      userId: 'ann',
      customerId: 'cus_1',
      subscriptionId: 'sub_1',
      paymentIntentId: null,
      metadata: {
        userId: 'ann',
        [GAZETTE_FAMILY_KEY]: LEES,
        [GAZETTE_PLAN_KEY]: 'yearly',
        [GAZETTE_PRICE_KEY]: 'price_y2',
      },
      shipping,
    }
    expect(await gazetteCheckoutCompleted(db, checkout)).toBe('recorded')
    const odd = { ...checkout.metadata, [GAZETTE_PLAN_KEY]: 'weekly', [GAZETTE_PRICE_KEY]: '' }
    await gazetteCheckoutCompleted(db, { ...checkout, subscriptionId: 'sub_2', metadata: odd })
    const rows = await db.select().from(roomGazetteHouseholds)
    expect(rows.map((row) => [row.billingRef, row.plan, row.priceId]).toSorted()).toEqual([
      ['sub_1', 'yearly', 'price_y2'],
      ['sub_2', null, null],
    ])
  })
})

describe('the reminder before a yearly subscription renews', () => {
  const run = async (now = NOW, sends = true) => {
    const sent: GazetteRenewalNotice[] = []
    const report = await remindGazetteRenewals(db, {
      now,
      price: (priceId) => fetchPrice({ priceId }),
      familyName: async () => 'The Lees',
      send: async (notice) => {
        if (sends) sent.push(notice)
        return sends
      },
    })
    return { report, sent }
  }

  it('says the day and the amount to the person who pays, once', async () => {
    await household('sub_1', { priceId: 'price_y2' })
    await subscription('sub_1', 'active')
    const first = await run()
    expect(first.report).toEqual({ reminded: 1, failed: 0, skipped: 0 })
    expect(first.sent).toEqual([
      {
        to: 'ann@example.com',
        name: 'ann name',
        familyId: LEES,
        familyName: 'The Lees',
        renewsAt: new Date(NOW + 10 * DAY),
        amount: 5000,
        currency: 'usd',
      },
    ])
    for (const later of [NOW + DAY, NOW + 9 * DAY]) {
      expect((await run(later)).sent).toEqual([])
    }
  })

  it('starts the notice that many days ahead, and stops at the renewal', async () => {
    await household('sub_1')
    const renewsAt = NOW + 60 * DAY
    await subscription('sub_1', 'active', { currentPeriodEnd: new Date(renewsAt) })
    const before = renewsAt - (GAZETTE_RENEWAL_NOTICE_DAYS + 1) * DAY
    expect(await dueGazetteRenewals(db, before)).toEqual([])
    expect(await dueGazetteRenewals(db, renewsAt + DAY)).toEqual([])
    expect(await dueGazetteRenewals(db, renewsAt - GAZETTE_RENEWAL_NOTICE_DAYS * DAY)).toHaveLength(
      1,
    )
  })

  it('comes again the next year, for the next renewal', async () => {
    await household('sub_1')
    await subscription('sub_1', 'active')
    expect((await run()).sent).toHaveLength(1)
    const nextYear = NOW + 375 * DAY
    await db.update(entitlements).set({ currentPeriodEnd: new Date(nextYear) })
    expect((await run(NOW + 30 * DAY)).sent).toEqual([])
    const again = await run(nextYear - 5 * DAY)
    expect(again.sent.map((notice) => notice.renewsAt)).toEqual([new Date(nextYear)])
  })

  it('is not sent for a monthly plan, one that will not renew, or one that is not running', async () => {
    await household('sub_monthly', { plan: 'monthly', priceId: 'price_m' })
    await household('sub_ending')
    await household('sub_late')
    await household('sub_over')
    await household('sub_starting')
    await subscription('sub_monthly', 'active')
    await subscription('sub_ending', 'active', { scheduledChangeAction: 'cancel' })
    await subscription('sub_late', 'past_due')
    await subscription('sub_over', 'canceled')
    expect(await run()).toEqual({ report: { reminded: 0, failed: 0, skipped: 0 }, sent: [] })
  })

  it('is sent if renewal is turned back on inside the notice', async () => {
    await household('sub_1')
    await subscription('sub_1', 'active', { scheduledChangeAction: 'cancel' })
    expect((await run()).sent).toEqual([])
    await db.update(entitlements).set({ scheduledChangeAction: null })
    expect((await run(NOW + DAY)).sent).toHaveLength(1)
  })

  it('is tried again the next night when it could not be sent or Stripe did not answer', async () => {
    await household('sub_1')
    await subscription('sub_1', 'active')
    expect((await run(NOW, false)).report).toEqual({ reminded: 0, failed: 1, skipped: 0 })
    const down = await remindGazetteRenewals(db, {
      now: NOW,
      price: async () => {
        throw new Error('no answer')
      },
      familyName: async () => null,
      send: async () => true,
    })
    expect(down).toEqual({ reminded: 0, failed: 1, skipped: 0 })
    expect((await run(NOW + DAY)).sent).toHaveLength(1)
  })

  it('says nothing when the household has no yearly price on record', async () => {
    await household('sub_unknown', { priceId: null })
    await household('sub_wrong', { priceId: 'price_m' })
    await subscription('sub_unknown', 'active')
    await subscription('sub_wrong', 'active')
    expect(await run()).toEqual({ report: { reminded: 0, failed: 0, skipped: 2 }, sent: [] })
    const [row] = await db
      .select()
      .from(roomGazetteHouseholds)
      .where(eq(roomGazetteHouseholds.billingRef, 'sub_wrong'))
    expect(row?.renewalRemindedFor).toBeNull()
  })
})
