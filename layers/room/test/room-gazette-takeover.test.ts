// Someone else takes over paying for a household, against a real D1.
//
// Stripe's webhook payloads are delivered the way the webhook route delivers
// them: a completed checkout to the room's handler, a subscription event
// through billing's normalizer into `entitlements`, then the room's
// billing-outcome handler. The only fakes are the three things the room asks
// of the outside: Stripe's two subscription calls, and the mail.

import { env } from 'cloudflare:test'
import { drizzle } from 'drizzle-orm/d1'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import * as schema from '~~/server/db/schema'
import { readCompletedCheckout } from '#layers/billing/server/utils/checkout-completed'
import { applyBillingEvent } from '#layers/billing/server/utils/entitlements'
import { normalizeStripeEvent, type StripeEvent } from '#layers/billing/server/utils/stripe-events'
import { priceCatalogue } from '#layers/billing/server/utils/stripe-prices'

import { clearRoomFamiliesForTest, registerRoomFamilies } from '../server/utils/room-families'
import {
  GAZETTE_FAMILY_KEY,
  GAZETTE_PLAN_KEY,
  GAZETTE_PRICE_KEY,
  GAZETTE_STARTS_KEY,
  GAZETTE_TAKEOVER_KEY,
  gazetteCheckoutCompleted,
} from '../server/utils/room-gazette-checkout'
import {
  purgeGazetteTakeovers,
  settleGazetteTakeovers,
  undoGazetteTakeover,
} from '../server/utils/room-gazette-handover'
import { gazettePriceId } from '../server/utils/room-gazette-plans'
import {
  familyGazetteHouseholds,
  gazetteFurtherHousehold,
  gazetteHouseholdsPaidBy,
  payerGazetteRunning,
  recordGazetteHousehold,
} from '../server/utils/room-gazette-post'
import {
  GAZETTE_TAKEOVER_LEAD_MS,
  planGazetteTakeover,
  waitingGazetteTakeover,
  type GazetteTakeoverDeps,
  type GazetteTakeoverNotice,
} from '../server/utils/room-gazette-takeover'
import { gazetteTakeoverView } from '../server/utils/room-gazette-takeover-view'

const db = drizzle(env.DB, { schema })
const { users, entitlements, billingEvents, roomGazetteHouseholds, roomGazetteTakeovers } = schema

const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
const STONES = 'bbbbbbbb-0000-4000-8000-000000000002'
const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const NOW = Date.parse('2026-12-05T12:00:00Z')
/** The moment what ann paid for runs out: the hand-over. */
const END = NOW + 30 * DAY
const seconds = (ms: number) => Math.floor(ms / 1000)

const prices = {
  stripePriceMonthly: 'price_m',
  stripePriceYearly: 'price_y',
  stripePriceMonthlyFurther: 'price_m2',
  stripePriceYearlyFurther: 'price_y2',
}
const CATALOGUE = priceCatalogue(prices)
const shipping = {
  name: 'Robert Lee',
  line1: '1 Example Street',
  line2: null,
  city: 'Springfield',
  state: 'NY',
  postalCode: '10001',
  country: 'US',
}

// What the room asked of Stripe and of the mail, in order.
let calls: string[]
let told: GazetteTakeoverNotice[]
const deps: GazetteTakeoverDeps = {
  setRenewal: async (subscriptionId, renew) => {
    calls.push(`renew:${subscriptionId}:${renew}`)
  },
  cancel: async (subscriptionId) => {
    calls.push(`cancel:${subscriptionId}`)
  },
  tell: async (notice) => {
    told.push(notice)
  },
}

let eventNumber = 0
const stripeEvent = (type: string, object: Record<string, unknown>, at: number): StripeEvent => ({
  id: `evt_${++eventNumber}`,
  type,
  created: seconds(at),
  data: { object },
})

/** A `customer.subscription.*` payload as Stripe sends it on a current API version. */
const subscriptionEvent = (
  type: 'created' | 'updated' | 'deleted',
  sub: { id: string; userId: string; status: string; until: number; priceId?: string },
  at: number,
  over: Record<string, unknown> = {},
) =>
  stripeEvent(
    `customer.subscription.${type}`,
    {
      id: sub.id,
      object: 'subscription',
      status: sub.status,
      customer: `cus_${sub.userId}`,
      metadata: { userId: sub.userId },
      cancel_at_period_end: false,
      cancel_at: null,
      latest_invoice: `in_${sub.id}`,
      items: {
        data: [
          {
            current_period_end: seconds(sub.until),
            price: { id: sub.priceId ?? 'price_m', product: 'prod_gazette' },
          },
        ],
      },
      ...over,
    },
    at,
  )

/** The `checkout.session.completed` of a takeover: a trial, so nothing was paid. */
const takeoverCheckout = (
  sub: string,
  userId: string,
  householdId: string,
  at: number,
  over: Record<string, string> = {},
) =>
  stripeEvent(
    'checkout.session.completed',
    {
      id: `cs_${sub}`,
      object: 'checkout.session',
      mode: 'subscription',
      payment_status: 'no_payment_required',
      subscription: sub,
      payment_intent: null,
      customer: `cus_${userId}`,
      client_reference_id: userId,
      metadata: {
        userId,
        [GAZETTE_FAMILY_KEY]: LEES,
        [GAZETTE_PLAN_KEY]: 'monthly',
        [GAZETTE_PRICE_KEY]: 'price_m',
        [GAZETTE_TAKEOVER_KEY]: householdId,
        [GAZETTE_STARTS_KEY]: String(seconds(END)),
        ...over,
      },
      collected_information: { shipping_details: null },
    },
    at,
  )

/** Deliver one Stripe event as the webhook route and the room's plugin do. */
async function deliver(event: StripeEvent, now: number) {
  const checkout = readCompletedCheckout(event)
  const handled = checkout?.paid
    ? await gazetteCheckoutCompleted(db, checkout, { deps, now })
    : null
  const billingEvent = await normalizeStripeEvent(event, {
    lineItems: async () => [],
    paymentRefs: async () => null,
  })
  if (billingEvent) {
    await applyBillingEvent(db, billingEvent, CATALOGUE)
    if (billingEvent.event_type.startsWith('subscription.')) {
      await settleGazetteTakeovers(
        db,
        {
          now,
          ref: billingEvent.data.id,
          ended: billingEvent.event_type === 'subscription.canceled',
        },
        deps,
      )
    }
  }
  return handled
}

const OLD = { id: 'sub_old', userId: 'ann', status: 'active', until: END }
const NEW = { id: 'sub_new', userId: 'bob', status: 'trialing', until: END }

/** Ann pays for Robert's household in the Lees, running until END. Its id. */
async function annsHousehold(billingRef = 'sub_old', familyId = LEES) {
  await recordGazetteHousehold(db, {
    familyId,
    paidBy: 'ann',
    billingRef,
    shipping,
    plan: 'monthly',
    priceId: 'price_m',
  })
  await deliver(subscriptionEvent('created', { ...OLD, id: billingRef }, NOW - DAY), NOW - DAY)
  const [row] = await db
    .select()
    .from(roomGazetteHouseholds)
    .where(eq(roomGazetteHouseholds.billingRef, billingRef))
  return row!.id
}

/** Bob completes the takeover checkout a minute from NOW; the trial starts. */
async function bobTakesOver(householdId: string) {
  const handled = await deliver(takeoverCheckout('sub_new', 'bob', householdId, NOW), NOW)
  await deliver(subscriptionEvent('created', NEW, NOW + 1000), NOW + 1000)
  return handled
}

const household = async (id: string) =>
  (await db.select().from(roomGazetteHouseholds).where(eq(roomGazetteHouseholds.id, id)))[0]!
const takeover = async () => (await db.select().from(roomGazetteTakeovers))[0]

beforeEach(async () => {
  calls = []
  told = []
  await db.delete(roomGazetteTakeovers)
  await db.delete(roomGazetteHouseholds)
  await db.delete(billingEvents)
  await db.delete(entitlements)
  await db.delete(users)
  for (const id of ['ann', 'bob', 'cat', 'dan']) {
    await db.insert(users).values({ id, email: `${id}@example.com`, name: `${id} name` })
  }
  // Dan has an account and is in neither family.
  registerRoomFamilies({
    membership: async (_db, userId, familyId) =>
      [LEES, STONES].includes(familyId) && ['ann', 'bob', 'cat'].includes(userId)
        ? { id: familyId, name: 'The Lees', closed: false, organiser: userId === 'ann' }
        : null,
    list: async () => [],
    members: async () => [],
    start: async () => ({ status: 'unavailable' }),
  })
})
afterEach(() => clearRoomFamiliesForTest())

describe('who can take over, and from when', () => {
  it('is a member who does not pay, from the moment the paid time ends', async () => {
    const id = await annsHousehold()
    const plan = await planGazetteTakeover(db, {
      familyId: LEES,
      householdId: id,
      userId: 'bob',
      now: NOW,
    })
    expect(plan).toMatchObject({ ok: true, startsAt: new Date(END), renews: true })
  })

  it('is not the person who already pays, nor for a household of another family', async () => {
    const id = await annsHousehold()
    const ask = (userId: string, familyId = LEES) =>
      planGazetteTakeover(db, { familyId, householdId: id, userId, now: NOW })
    expect(await ask('ann')).toEqual({ ok: false, reason: 'yours' })
    expect(await ask('bob', STONES)).toEqual({ ok: false, reason: 'not-found' })
  })

  it('is not offered with less than the lead left, which Stripe could not defer a charge to', async () => {
    const id = await annsHousehold()
    const at = (now: number) =>
      planGazetteTakeover(db, { familyId: LEES, householdId: id, userId: 'bob', now })
    expect(await at(END - GAZETTE_TAKEOVER_LEAD_MS)).toMatchObject({ ok: true })
    expect(await at(END - GAZETTE_TAKEOVER_LEAD_MS + 1000)).toEqual({
      ok: false,
      reason: 'too-soon',
    })
  })

  it('is not offered for a household that is late or over', async () => {
    const id = await annsHousehold()
    for (const status of ['past_due', 'canceled']) {
      await db.update(entitlements).set({ status })
      expect(
        await planGazetteTakeover(db, { familyId: LEES, householdId: id, userId: 'bob', now: NOW }),
        status,
      ).toEqual({ ok: false, reason: 'not-running' })
    }
  })
})

describe("the new payer's price", () => {
  const priceFor = async (userId: string, householdId: string) =>
    gazettePriceId(
      prices,
      'monthly',
      (await gazetteFurtherHousehold(db, LEES, userId, householdId)).further,
    )

  it('is the plain one: the household being taken over does not count against them', async () => {
    const id = await annsHousehold()
    expect(await priceFor('bob', id)).toBe('price_m')
    // Without leaving it out, the family's one running household would make it a further one.
    expect((await gazetteFurtherHousehold(db, LEES, 'bob')).further).toBe(true)
  })

  it('is the lower one when they already pay for a running household, in any family', async () => {
    const id = await annsHousehold()
    await recordGazetteHousehold(db, {
      familyId: STONES,
      paidBy: 'bob',
      billingRef: 'sub_bobs',
      shipping,
    })
    await deliver(
      subscriptionEvent('created', { ...OLD, id: 'sub_bobs', userId: 'bob' }, NOW - DAY),
      NOW,
    )
    expect(await priceFor('bob', id)).toBe('price_m2')
  })

  it('is the lower one when the family has another running household', async () => {
    const id = await annsHousehold()
    await annsHousehold('sub_other')
    expect(await priceFor('bob', id)).toBe('price_m2')
  })
})

describe('a takeover is scheduled', () => {
  it('sets the old subscription to end on the day and leaves the household with its payer', async () => {
    const id = await annsHousehold()
    expect(await bobTakesOver(id)).toBe('scheduled')

    expect(calls).toEqual(['renew:sub_old:false'])
    expect(await takeover()).toMatchObject({
      householdId: id,
      familyId: LEES,
      fromUser: 'ann',
      fromRef: 'sub_old',
      toUser: 'bob',
      billingRef: 'sub_new',
      plan: 'monthly',
      priceId: 'price_m',
      startsAt: new Date(END),
      restoreRenewal: true,
      state: 'scheduled',
    })
    expect(await household(id)).toMatchObject({ paidBy: 'ann', billingRef: 'sub_old' })
    expect(told).toEqual([
      {
        kind: 'scheduled',
        to: 'ann',
        other: 'bob',
        toOldPayer: true,
        familyId: LEES,
        recipient: 'Robert Lee',
        startsAt: new Date(END),
        renews: true,
      },
    ])
  })

  it('counts the household once while both subscriptions exist, and bob pays for none yet', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    const [waiting] = await db
      .select()
      .from(entitlements)
      .where(eq(entitlements.billingRef, 'sub_new'))
    expect(waiting).toMatchObject({ userId: 'bob', status: 'trialing' })
    expect(await familyGazetteHouseholds(db, LEES)).toBe(1)
    expect(await payerGazetteRunning(db, 'bob')).toBe(false)
    expect(await gazetteHouseholdsPaidBy(db, LEES, 'bob')).toEqual([])
    expect((await gazetteHouseholdsPaidBy(db, LEES, 'ann')).map((mine) => mine.id)).toEqual([id])
  })

  it('does not touch renewal that was already off, so undoing leaves it off', async () => {
    const id = await annsHousehold()
    await deliver(
      subscriptionEvent('updated', OLD, NOW - 1000, { cancel_at: seconds(END) }),
      NOW - 1000,
    )
    expect(await bobTakesOver(id)).toBe('scheduled')
    expect(calls).toEqual([])
    expect(await takeover()).toMatchObject({ restoreRenewal: false })
  })

  it('is kept once when Stripe delivers the checkout twice, and the payer is told once', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    expect(await deliver(takeoverCheckout('sub_new', 'bob', id, NOW), NOW + 5000)).toBe('exists')
    expect(await db.select().from(roomGazetteTakeovers)).toHaveLength(1)
    expect(told).toHaveLength(1)
  })

  it('refuses someone who is not in the family, and cancels what their checkout made', async () => {
    const id = await annsHousehold()
    expect(await deliver(takeoverCheckout('sub_dan', 'dan', id, NOW), NOW)).toBe('refused')
    expect(calls).toEqual(['cancel:sub_dan'])
    expect(await takeover()).toBeUndefined()
    expect(told).toEqual([])
  })

  it('refuses a second takeover of the same household: the first stands', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    calls = []
    expect(await deliver(takeoverCheckout('sub_cat', 'cat', id, NOW), NOW + 5000)).toBe('refused')
    expect(calls).toEqual(['cancel:sub_cat'])
    expect(await takeover()).toMatchObject({ toUser: 'bob', state: 'scheduled' })
  })

  it('refuses a checkout whose first charge is not the moment the paid time ends', async () => {
    const id = await annsHousehold()
    const moved = { [GAZETTE_STARTS_KEY]: String(seconds(END) - 60) }
    expect(await deliver(takeoverCheckout('sub_new', 'bob', id, NOW, moved), NOW)).toBe('refused')
    expect(calls).toEqual(['cancel:sub_new'])
  })

  it('cancels the new subscription when the old one cannot be set to end', async () => {
    const id = await annsHousehold()
    const failing = {
      ...deps,
      setRenewal: async () => {
        throw new Error('stripe is down')
      },
    }
    const checkout = readCompletedCheckout(takeoverCheckout('sub_new', 'bob', id, NOW))!
    await expect(
      gazetteCheckoutCompleted(db, checkout, { deps: failing, now: NOW }),
    ).rejects.toThrow('stripe is down')
    expect(calls).toEqual(['cancel:sub_new'])
    expect(await takeover()).toBeUndefined()
  })
})

describe('the hand-over day', () => {
  const oldEnds = () =>
    deliver(subscriptionEvent('deleted', { ...OLD, status: 'canceled' }, END + 1000), END + 1000)
  const newStarts = (status = 'active') =>
    deliver(
      subscriptionEvent('updated', { ...NEW, status, until: END + 30 * DAY }, END + 2000),
      END + 2000,
    )

  it.each([
    ['the old subscription ends first', [oldEnds, newStarts]],
    ['the first charge is told first', [newStarts, oldEnds]],
  ] as const)('moves the payer and keeps the household when %s', async (_name, events) => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    const before = await household(id)

    for (const event of events) {
      await event()
      // One household, running, at every step: never none, never two.
      expect(await familyGazetteHouseholds(db, LEES)).toBe(1)
      expect(await db.select().from(roomGazetteHouseholds)).toHaveLength(1)
    }

    expect(await household(id)).toEqual({
      ...before,
      paidBy: 'bob',
      billingRef: 'sub_new',
      plan: 'monthly',
      priceId: 'price_m',
      renewalRemindedFor: null,
    })
    expect(await takeover()).toMatchObject({ state: 'done' })
    expect(await gazetteHouseholdsPaidBy(db, LEES, 'ann')).toEqual([])
    const [mine] = await gazetteHouseholdsPaidBy(db, LEES, 'bob')
    expect(mine).toMatchObject({ id, state: 'running', line1: '1 Example Street', renews: true })
    expect(await payerGazetteRunning(db, 'bob')).toBe(true)
    expect(await payerGazetteRunning(db, 'ann')).toBe(false)
    // Nothing was asked of Stripe on the day, and nobody is mailed about it.
    expect(calls).toEqual(['renew:sub_old:false'])
    expect(told).toHaveLength(1)
  })

  it('is the new payer’s, and late, when their first charge fails', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    await oldEnds()
    await newStarts('active')
    await deliver(
      subscriptionEvent(
        'updated',
        { ...NEW, status: 'past_due', until: END + 30 * DAY },
        END + HOUR,
      ),
      END + HOUR,
    )
    const [mine] = await gazetteHouseholdsPaidBy(db, LEES, 'bob')
    expect(mine).toMatchObject({ id, state: 'late' })
    // Nothing is posted on a failed payment, and nothing goes back to ann.
    expect(await familyGazetteHouseholds(db, LEES)).toBe(0)
    expect(await gazetteHouseholdsPaidBy(db, LEES, 'ann')).toEqual([])
  })

  it('cannot be undone once the day has come', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    const undo = { familyId: LEES, householdId: id, userId: 'ann', now: END }
    expect(await undoGazetteTakeover(db, undo, deps)).toBe('too-late')
    expect(await takeover()).toMatchObject({ state: 'scheduled' })
  })
})

describe('undoing it before the day', () => {
  const undo = (userId: string, id: string) =>
    undoGazetteTakeover(db, { familyId: LEES, householdId: id, userId, now: NOW + DAY }, deps)

  it('by the new payer: their subscription is cancelled and the old one renews as before', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    calls = []
    told = []
    expect(await undo('bob', id)).toBe('undone')
    expect(calls).toEqual(['cancel:sub_new', 'renew:sub_old:true'])
    expect(await takeover()).toMatchObject({ state: 'undone' })
    expect(await household(id)).toMatchObject({ paidBy: 'ann', billingRef: 'sub_old' })
    expect(told).toMatchObject([
      { kind: 'undone', to: 'ann', other: 'bob', toOldPayer: true, renews: true },
    ])
    expect(await waitingGazetteTakeover(db, id)).toBeNull()
  })

  it('by the old payer: the same, and the new payer is told', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    calls = []
    told = []
    expect(await undo('ann', id)).toBe('undone')
    expect(calls).toEqual(['cancel:sub_new', 'renew:sub_old:true'])
    expect(told).toMatchObject([{ kind: 'undone', to: 'bob', other: 'ann', toOldPayer: false }])
    // Stripe then says the new subscription is over: nothing more happens.
    await deliver(
      subscriptionEvent('deleted', { ...NEW, status: 'canceled' }, NOW + DAY),
      NOW + DAY,
    )
    expect(calls).toHaveLength(2)
    expect(told).toHaveLength(1)
    expect(await familyGazetteHouseholds(db, LEES)).toBe(1)
  })

  it('leaves renewal off when the old payer had turned it off before', async () => {
    const id = await annsHousehold()
    await deliver(
      subscriptionEvent('updated', OLD, NOW - 1000, { cancel_at: seconds(END) }),
      NOW - 1000,
    )
    await bobTakesOver(id)
    told = []
    expect(await undo('bob', id)).toBe('undone')
    expect(calls).toEqual(['cancel:sub_new'])
    expect(told).toMatchObject([{ kind: 'undone', to: 'ann', renews: false }])
  })

  it('is for the two people only', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    calls = []
    expect(await undo('cat', id)).toBe('not-found')
    expect(await undo('dan', id)).toBe('not-found')
    expect(calls).toEqual([])
    expect(await takeover()).toMatchObject({ state: 'scheduled' })
  })

  it('happens by itself when the new subscription is cancelled somewhere else', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    calls = []
    told = []
    await deliver(
      subscriptionEvent('deleted', { ...NEW, status: 'canceled' }, NOW + DAY),
      NOW + DAY,
    )
    expect(calls).toEqual(['cancel:sub_new', 'renew:sub_old:true'])
    expect(await takeover()).toMatchObject({ state: 'undone' })
    expect(told).toMatchObject([{ kind: 'withdrawn', to: 'ann', toOldPayer: true, renews: true }])
  })

  it('happens by itself when the new payer deletes their account, which takes their rows first', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    calls = []
    told = []
    // Deleting an account removes its billing rows and cancels at Stripe;
    // Stripe's word that it ended then finds no row to say so.
    await db.delete(entitlements).where(eq(entitlements.billingRef, 'sub_new'))
    await settleGazetteTakeovers(db, { now: NOW + DAY, ref: 'sub_new', ended: true }, deps)
    expect(calls).toEqual(['cancel:sub_new', 'renew:sub_old:true'])
    expect(await takeover()).toMatchObject({ state: 'undone' })
    expect(told).toMatchObject([{ kind: 'withdrawn', to: 'ann' }])
  })

  it('happens by itself when the old payer deletes their account, which takes the address', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    calls = []
    told = []
    await db.delete(roomGazetteHouseholds)
    await deliver(
      subscriptionEvent('deleted', { ...OLD, status: 'canceled' }, NOW + DAY),
      NOW + DAY,
    )
    expect(calls).toEqual(['cancel:sub_new'])
    expect(await takeover()).toMatchObject({ state: 'undone' })
    expect(told).toMatchObject([{ kind: 'ended', to: 'bob', recipient: null }])
  })

  it('happens by itself when the household ends early: there is nothing to take over', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    calls = []
    told = []
    await deliver(
      subscriptionEvent('deleted', { ...OLD, status: 'canceled' }, NOW + DAY),
      NOW + DAY,
    )
    expect(calls).toEqual(['cancel:sub_new'])
    expect(await takeover()).toMatchObject({ state: 'undone' })
    expect(await household(id)).toMatchObject({ paidBy: 'ann', billingRef: 'sub_old' })
    expect(told).toMatchObject([{ kind: 'ended', to: 'bob', toOldPayer: false }])
  })
})

describe('forgetting', () => {
  it('deletes a settled takeover once an address would be gone too, never a waiting one', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    expect(await purgeGazetteTakeovers(db, { now: NOW + 400 * DAY })).toMatchObject({ count: 0 })
    await undoGazetteTakeover(
      db,
      { familyId: LEES, householdId: id, userId: 'bob', now: NOW + DAY },
      deps,
    )
    expect(await purgeGazetteTakeovers(db, { now: NOW + 45 * DAY })).toMatchObject({ count: 0 })
    expect(await purgeGazetteTakeovers(db, { now: NOW + 47 * DAY })).toMatchObject({ count: 1 })
    expect(await takeover()).toBeUndefined()
  })
})

describe('what the paying page shows', () => {
  const view = (userId: string, now = NOW) =>
    gazetteTakeoverView(db, LEES, userId, {
      now,
      names: new Map([
        ['ann', 'Ann'],
        ['bob', 'Bob'],
        ['cat', 'Cat'],
      ]),
      offer: async (further) => ({
        plans: [{ id: 'monthly', amount: further ? 500 : 900, currency: 'usd' }],
        further,
      }),
      price: async () => ({ amount: 900, currency: 'usd' }),
    })

  it('offers a member the household at their price, by name and payer, never the address', async () => {
    const id = await annsHousehold()
    const { others, waiting } = await view('bob')
    expect(others).toEqual([
      {
        id,
        recipient: 'Robert Lee',
        paidBy: 'Ann',
        until: new Date(END).toISOString(),
        takeover: 'open',
        plans: [{ id: 'monthly', amount: 900, currency: 'usd' }],
        further: false,
        plan: null,
        by: null,
      },
    ])
    expect(waiting.size).toBe(0)
    // The payer is not offered their own.
    expect((await view('ann')).others).toEqual([])
  })

  it('says it is too soon near the paid date', async () => {
    await annsHousehold()
    const { others } = await view('bob', END - DAY)
    expect(others).toMatchObject([{ takeover: 'soon', plans: [] }])
  })

  it('shows each of the three people where a waiting takeover stands', async () => {
    const id = await annsHousehold()
    await bobTakesOver(id)
    expect((await view('bob')).others).toMatchObject([
      { id, takeover: 'mine', plan: { id: 'monthly', amount: 900, currency: 'usd' } },
    ])
    expect((await view('cat')).others).toMatchObject([{ id, takeover: 'taken', by: 'Bob' }])
    expect((await view('ann')).waiting.get(id)).toEqual({
      by: 'Bob',
      startsAt: new Date(END).toISOString(),
    })
  })
})
