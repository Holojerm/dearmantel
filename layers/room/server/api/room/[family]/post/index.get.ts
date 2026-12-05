// GET /api/room/<family>/post — the gazette by post, as this member sees it:
// what it costs, and the households they pay for. Nobody is shown a household
// someone else pays for.

import { db } from '@nuxthub/db'

import { checkoutOptionsFromConfig } from '#layers/billing/server/utils/stripe-prices'

import type { GazettePost } from '../../../../../shared/utils/room-gazette-post'
import { requireRoom } from '../../../../utils/room-access'
import { gazettePlans } from '../../../../utils/room-gazette-plans'
import { gazetteHouseholdsPaidBy } from '../../../../utils/room-gazette-post'

export default defineEventHandler(async (event): Promise<GazettePost> => {
  const { user, family } = await requireRoom(event)
  const config = useRuntimeConfig(event)
  const plans = family.closed
    ? []
    : await gazettePlans({
        secretKey: config.stripe.secretKey,
        apiBase: config.stripe.apiBase,
        prices: config.public,
      })
  const mine = await gazetteHouseholdsPaidBy(db, family.id, user.id)
  return {
    family,
    available: plans.length > 0,
    plans,
    countries: checkoutOptionsFromConfig(config.billing).shippingCountries,
    mine: mine.map(({ billingRef: _ref, ...household }) => household),
  }
})
