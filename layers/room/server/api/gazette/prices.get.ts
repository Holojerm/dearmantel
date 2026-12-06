// GET /api/gazette/prices — what the gazette by post costs a first household
// and a further one, for the public /gazette page. Public (registered in the
// room plugin): it says only what Stripe Checkout would charge, and it is
// empty until wrangler.toml has price ids and the Worker has the Stripe key.
// Prices are cached per isolate (room-gazette-plans.ts), so a visit does not
// reach Stripe.

import type { GazettePrices } from '../../../shared/utils/gazette-page'
import { gazetteOffer } from '../../utils/room-gazette-plans'

export default defineEventHandler(async (event): Promise<GazettePrices> => {
  const config = useRuntimeConfig(event)
  const { plans, furtherPlans } = await gazetteOffer({
    secretKey: config.stripe.secretKey,
    apiBase: config.stripe.apiBase,
    prices: config.public,
    further: false,
  })
  return { plans, furtherPlans }
})
