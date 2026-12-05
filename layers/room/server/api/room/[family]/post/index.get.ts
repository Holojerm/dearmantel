// GET /api/room/<family>/post — the gazette by post, as this member sees it:
// what it costs, the households they pay for, and the running households
// others in the family pay for, which they can offer to pay for instead. Of
// someone else's household a member is shown the name it is posted to and who
// pays, never the address.

import { db } from '@nuxthub/db'

import { checkoutOptionsFromConfig } from '#layers/billing/server/utils/stripe-prices'

import type { GazettePost } from '../../../../../shared/utils/room-gazette-post'
import { requireRoom } from '../../../../utils/room-access'
import { gazetteOffer, gazettePriceDetails } from '../../../../utils/room-gazette-plans'
import {
  gazetteFurtherHousehold,
  gazetteHouseholdsPaidBy,
} from '../../../../utils/room-gazette-post'
import { gazetteMemberNames } from '../../../../utils/room-gazette-takeover-deps'
import { gazetteTakeoverView } from '../../../../utils/room-gazette-takeover-view'

export default defineEventHandler(async (event): Promise<GazettePost> => {
  const { user, family } = await requireRoom(event)
  const config = useRuntimeConfig(event)
  const stripe = { secretKey: config.stripe.secretKey, apiBase: config.stripe.apiBase }
  const offerFor = (further: boolean) =>
    family.closed
      ? Promise.resolve({ plans: [], further: false, furtherPlans: [] })
      : gazetteOffer({ ...stripe, prices: config.public, further })

  const { further, paysAlready } = await gazetteFurtherHousehold(db, family.id, user.id)
  const offer = await offerFor(further)
  const mine = await gazetteHouseholdsPaidBy(db, family.id, user.id)
  const names = await gazetteMemberNames(db, family.id)
  const { others, waiting } = await gazetteTakeoverView(db, family.id, user.id, {
    now: Date.now(),
    names,
    offer: offerFor,
    price: async (priceId) => {
      if (!stripe.secretKey) return null
      try {
        const price = await gazettePriceDetails(priceId, stripe)
        return price.unitAmount === null
          ? null
          : { amount: price.unitAmount, currency: price.currency }
      } catch {
        return null
      }
    },
  })
  return {
    family,
    available: offer.plans.length > 0,
    ...offer,
    paysAlready,
    countries: checkoutOptionsFromConfig(config.billing).shippingCountries,
    mine: mine.map(({ billingRef: _ref, ...household }) => ({
      ...household,
      takeover: waiting.get(household.id) ?? null,
    })),
    others,
    members: [...names].filter(([id]) => id !== user.id).map(([id, name]) => ({ id, name })),
  }
})
