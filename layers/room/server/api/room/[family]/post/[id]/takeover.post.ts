// POST /api/room/<family>/post/<household>/takeover — a member who does not
// pay for this household starts paying for it. Answers with the address of
// Stripe's checkout page, which takes the card now and charges nothing until
// the day the current payer's paid time ends.
//
// The body names a plan and nothing else. The server decides the rest: that
// the caller is in the family, that the household is running and far enough
// from its paid date, the price (the plain one unless the caller already pays
// for a running household or the family has another running; the household
// being taken over does not count against them), and the moment of the first
// charge. The checkout asks for no address: the household keeps the one it
// has, which the new payer sees from the day they pay. Nothing changes until
// Stripe's webhook says the checkout was completed (room-gazette-takeover.ts).
// It always renews; cancelling is one button once it is theirs.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { getBillingOverview } from '#layers/billing/server/utils/entitlements'
import { StripeApiError, createCheckoutSession } from '#layers/billing/server/utils/stripe-api'
import { checkoutOptionsFromConfig } from '#layers/billing/server/utils/stripe-prices'
import { logEvent } from '#server/utils/log'

import { requireRoom } from '../../../../../utils/room-access'
import {
  GAZETTE_FAMILY_KEY,
  GAZETTE_PLAN_KEY,
  GAZETTE_PRICE_KEY,
  GAZETTE_STARTS_KEY,
  GAZETTE_TAKEOVER_KEY,
} from '../../../../../utils/room-gazette-checkout'
import { gazettePriceId } from '../../../../../utils/room-gazette-plans'
import { gazetteFurtherHousehold } from '../../../../../utils/room-gazette-post'
import {
  planGazetteTakeover,
  type GazetteTakeoverRefusal,
} from '../../../../../utils/room-gazette-takeover'

const bodySchema = z.object({ plan: z.enum(['monthly', 'yearly']) })

const REFUSALS: Record<GazetteTakeoverRefusal, { statusCode: number; message: string }> = {
  'not-found': { statusCode: 404, message: 'That gazette is not in this family.' },
  yours: { statusCode: 409, message: 'You already pay for that gazette.' },
  'not-running': { statusCode: 409, message: 'That gazette is not running.' },
  taken: { statusCode: 409, message: 'Someone is already taking over paying for that gazette.' },
  'too-soon': {
    statusCode: 409,
    message:
      'What is paid for runs out too soon to change who pays before it does. You can take over after that day.',
  },
}

const longDay = (date: Date) =>
  date.toLocaleDateString('en-US', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

export default defineEventHandler(async (event) => {
  const { user, family } = await requireRoom(event)
  const { plan } = await readValidatedBody(event, bodySchema.parse)
  const householdId = getRouterParam(event, 'id') ?? ''
  if (family.closed) {
    throw createError({ statusCode: 409, message: 'This family is closed.' })
  }
  const takeover = await planGazetteTakeover(db, {
    familyId: family.id,
    householdId,
    userId: user.id,
    now: Date.now(),
  })
  if (!takeover.ok) throw createError(REFUSALS[takeover.reason])

  const config = useRuntimeConfig(event)
  const secretKey = config.stripe.secretKey
  const { further } = await gazetteFurtherHousehold(db, family.id, user.id, householdId)
  const priceId = gazettePriceId(config.public, plan, further)
  if (!secretKey || !priceId) {
    throw createError({
      statusCode: 503,
      message: 'The gazette by post is not for sale yet.',
      data: { code: 'checkout_unconfigured' },
    })
  }

  const starts = Math.floor(takeover.startsAt.getTime() / 1000)
  const day = longDay(takeover.startsAt)
  const each = plan === 'monthly' ? 'month' : 'year'
  const overview = await getBillingOverview(db, user.id)
  const back = `${getRequestURL(event).origin}/room/${family.id}/gazette/post`
  try {
    const session = await createCheckoutSession({
      secretKey,
      apiBase: config.stripe.apiBase,
      mode: 'subscription',
      priceId,
      userId: user.id,
      customerId: overview.providerCustomerId,
      customerEmail: user.email,
      successUrl: `${back}?checkout=taken`,
      cancelUrl: `${back}?checkout=canceled`,
      ...checkoutOptionsFromConfig(config.billing),
      // The household keeps its address: none is asked for.
      shippingCountries: [],
      trialEnd: starts,
      metadata: {
        [GAZETTE_FAMILY_KEY]: family.id,
        [GAZETTE_PLAN_KEY]: plan,
        [GAZETTE_PRICE_KEY]: priceId,
        [GAZETTE_TAKEOVER_KEY]: householdId,
        [GAZETTE_STARTS_KEY]: String(starts),
      },
      submitMessage: `Nothing is charged today. You take over paying for a gazette that is already posted, and it is paid for until ${day}. Your card is first charged that day, then each ${each} at the same price until you cancel. Cancelling is one button on the gazette page of your family room.`,
    })
    return { url: session.url }
  } catch (error) {
    const stripe = error instanceof StripeApiError ? error : null
    logEvent('error', 'gazette_takeover_checkout_failed', {
      plan,
      status: stripe?.status ?? 0,
      code: stripe?.code ?? null,
    })
    throw createError({
      statusCode: 502,
      message: 'That did not work. Try again.',
      data: { code: 'checkout_failed' },
    })
  }
})
