// GET /api/room/<family>/post — the gazette by post, as this member sees it:
// what it costs, and the households they pay for. Nobody is shown a household
// someone else pays for.

import { db } from '@nuxthub/db'

import { checkoutOptionsFromConfig } from '#layers/billing/server/utils/stripe-prices'

import type { GazettePost } from '../../../../../shared/utils/room-gazette-post'
import { requireRoom } from '../../../../utils/room-access'
import { gazetteOffer } from '../../../../utils/room-gazette-plans'
import {
  gazetteFurtherHousehold,
  gazetteHouseholdsPaidBy,
} from '../../../../utils/room-gazette-post'

export default defineEventHandler(async (event): Promise<GazettePost> => {
  const { user, family } = await requireRoom(event)
  const config = useRuntimeConfig(event)
  const { further, paysAlready } = await gazetteFurtherHousehold(db, family.id, user.id)
  const offer = family.closed
    ? { plans: [], further: false, furtherPlans: [] }
    : await gazetteOffer({
        secretKey: config.stripe.secretKey,
        apiBase: config.stripe.apiBase,
        prices: config.public,
        further,
      })
  const mine = await gazetteHouseholdsPaidBy(db, family.id, user.id)
  return {
    family,
    available: offer.plans.length > 0,
    ...offer,
    paysAlready,
    countries: checkoutOptionsFromConfig(config.billing).shippingCountries,
    mine: mine.map(({ billingRef: _ref, ...household }) => household),
  }
})
