// POST /api/room/<family>/post/checkout — start paying for one household's
// gazette. Answers with the address of Stripe's checkout page, which asks for
// the card.
//
// The household is a member of the family, or someone who only gets post
// (room-post-people.ts), named in the body (`for`), and it is posted to that
// person's one address: there must be one before checkout, and one person and
// one address get one copy, whoever pays. Stripe's page asks for
// no shipping address, so the payer never sees or edits the member's there.
// Stripe Tax works from the billing address the payer gives on that page: a
// destination address on the subscription would print on the payer's receipt,
// and only the member may see theirs (owner, 2026-12-05).
//
// The body names a plan and whether to renew, never a price or a family: the
// price comes from this server's config and the family from the address, after
// the membership check. Which of a plan's two prices is decided here too: the
// lower one when the person paying already pays for a running household in any
// family, or a household of this family is already running
// (room-gazette-plans.ts). Paying grants nothing by itself; the household is kept
// when Stripe's webhook says the checkout was paid.
//
// The body says whether it renews; the page starts with renewal on (owner,
// 2026-12-05) and Stripe's page says so above its button. For one that does
// not renew, Stripe cannot start a subscription that already ends, so billing
// marks it and switches renewal off as soon as it exists.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { getBillingOverview } from '#layers/billing/server/utils/entitlements'
import {
  RENEW_OFF,
  StripeApiError,
  createCheckoutSession,
} from '#layers/billing/server/utils/stripe-api'
import { checkoutOptionsFromConfig } from '#layers/billing/server/utils/stripe-prices'
import { logEvent } from '#server/utils/log'

import { requireRoom } from '../../../../utils/room-access'
import {
  gazetteAddressKnownTo,
  gazetteAddressStates,
  gazetteAddressTaken,
  mayPostGazetteTo,
} from '../../../../utils/room-gazette-addresses'
import {
  GAZETTE_FAMILY_KEY,
  GAZETTE_FOR_KEY,
  GAZETTE_PLAN_KEY,
  GAZETTE_PRICE_KEY,
} from '../../../../utils/room-gazette-checkout'
import { gazettePriceId } from '../../../../utils/room-gazette-plans'
import { gazetteFurtherHousehold, gazetteRecipients } from '../../../../utils/room-gazette-post'
import { gazettePeople, markPostPersonCheckout } from '../../../../utils/room-post-people'

const bodySchema = z.object({
  plan: z.enum(['monthly', 'yearly']),
  renew: z.boolean(),
  for: z.string().min(1).max(128),
  /** Started on the gift page, which Stripe sends them back to. */
  gift: z.boolean().default(false),
})

const ONCE = {
  monthly: 'This pays for one month. It does not renew, and nothing more is charged.',
  yearly: 'This pays for one year. It does not renew, and nothing more is charged.',
}
const RENEWS = {
  monthly:
    'This renews each month at the same price until you cancel. Cancelling is one button on the gazette page of your family room.',
  yearly:
    'This renews each year at the same price until you cancel. Cancelling is one button on the gazette page of your family room.',
}

export default defineEventHandler(async (event) => {
  const { user, family } = await requireRoom(event)
  await rateLimit(event, {
    name: 'gazette-checkout',
    limit: 20,
    windowSeconds: 600,
    identifier: user.id,
  })
  const { plan, renew, for: forUser, gift } = await readValidatedBody(event, bodySchema.parse)
  if (family.closed) {
    throw createError({ statusCode: 409, message: 'This family is closed.' })
  }
  const person = (await gazettePeople(db, family.id, user.id)).find((one) => one.id === forUser)
  if (!person) {
    throw createError({ statusCode: 400, message: 'Choose someone in this family.' })
  }
  if (!(await gazetteAddressStates(db, [forUser])).has(forUser)) {
    throw createError({ statusCode: 409, message: 'Add the address it goes to first.' })
  }
  const getting = await gazetteRecipients(db, family.id)
  if (getting.includes(forUser)) {
    throw createError({ statusCode: 409, message: 'The gazette is already posted to them.' })
  }
  // A copy goes to an address once, so a second one paid for could never be
  // posted, and nothing is posted where people asked for no more. Which of the
  // two it is, and so who lives with whom, is told only to someone who knows
  // the street already.
  const taken = await gazetteAddressTaken(db, family.id, forUser, getting)
  if (taken || !(await mayPostGazetteTo(db, forUser))) {
    const known = await gazetteAddressKnownTo(db, forUser, user.id)
    throw createError({
      statusCode: 409,
      message: !known
        ? 'We cannot post a gazette to them. Ask them, or write to us.'
        : taken
          ? 'The gazette already goes to that address.'
          : 'The people at that address asked us not to post to it.',
    })
  }

  const config = useRuntimeConfig(event)
  const secretKey = config.stripe.secretKey
  const { further } = await gazetteFurtherHousehold(db, family.id, user.id)
  const priceId = gazettePriceId(config.public, plan, further)
  if (!secretKey || !priceId) {
    throw createError({
      statusCode: 503,
      message: 'The gazette by post is not for sale yet.',
      data: { code: 'checkout_unconfigured' },
    })
  }

  const overview = await getBillingOverview(db, user.id)
  const back = `${getRequestURL(event).origin}/room/${family.id}/${gift ? 'gift' : 'gazette/post'}`
  const forThem = gift ? `for=${forUser}&` : ''
  if (person.postOnly) await markPostPersonCheckout(db, forUser, new Date())
  try {
    const session = await createCheckoutSession({
      secretKey,
      apiBase: config.stripe.apiBase,
      mode: 'subscription',
      priceId,
      userId: user.id,
      customerId: overview.providerCustomerId,
      customerEmail: user.email,
      successUrl: `${back}?${forThem}checkout=success`,
      cancelUrl: `${back}?${forThem}checkout=canceled`,
      ...checkoutOptionsFromConfig(config.billing),
      shippingCountries: [],
      metadata: {
        [GAZETTE_FAMILY_KEY]: family.id,
        [GAZETTE_FOR_KEY]: forUser,
        [GAZETTE_PLAN_KEY]: plan,
        [GAZETTE_PRICE_KEY]: priceId,
        ...(renew ? {} : { renew: RENEW_OFF }),
      },
      submitMessage: (renew ? RENEWS : ONCE)[plan],
    })
    return { url: session.url }
  } catch (error) {
    const stripe = error instanceof StripeApiError ? error : null
    logEvent('error', 'gazette_checkout_failed', {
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
