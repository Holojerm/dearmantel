// What differs here for the billing layer's browser specs
// (layers/billing/test/e2e/fork-config.ts). Nothing in this app is behind a
// plan: the one thing sold is the gazette by post, bought from the family room.
// So there is no gated page, and /account says nothing about a plan. The specs
// still check that a signed Stripe event grants and ends an entitlement.

import type { BillingE2e } from '../../layers/billing/test/e2e/fork-config'

export default { gatedPath: null, accountPlan: false } satisfies Partial<BillingE2e>
