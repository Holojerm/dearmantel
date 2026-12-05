// What the gazette by post costs, read from Stripe so the page shows what
// Checkout will charge. A plan is offered only when its price id is set, the
// price is active, and it bills at the interval the plan says: a yearly price
// pasted into the monthly variable is not sold as "a month".

import { retrievePrice, type PriceDetails } from '#layers/billing/server/utils/stripe-api'
import { priceForPlan, type PriceConfig } from '#layers/billing/server/utils/stripe-prices'

import type { GazettePlan, GazettePlanId } from '../../shared/utils/room-gazette-post'

export const GAZETTE_PLAN_IDS: readonly GazettePlanId[] = ['monthly', 'yearly']
const INTERVAL: Record<GazettePlanId, PriceDetails['interval']> = {
  monthly: 'month',
  yearly: 'year',
}

export const GAZETTE_PRICE_TTL_MS = 10 * 60 * 1000
const cache = new Map<string, { price: PriceDetails; at: number }>()

export interface GazettePlanDeps {
  secretKey: string
  apiBase?: string
  prices: PriceConfig
  fetchPrice?: typeof retrievePrice
  now?: number
}

export async function gazettePlans(deps: GazettePlanDeps): Promise<GazettePlan[]> {
  const { secretKey, apiBase, prices, fetchPrice = retrievePrice, now = Date.now() } = deps
  if (!secretKey) return []
  const plans: GazettePlan[] = []
  for (const id of GAZETTE_PLAN_IDS) {
    const priceId = priceForPlan(prices, id)?.priceId
    if (!priceId) continue
    let cached = cache.get(priceId)
    if (!cached || now - cached.at > GAZETTE_PRICE_TTL_MS) {
      try {
        cached = { price: await fetchPrice({ secretKey, apiBase, priceId }), at: now }
        cache.set(priceId, cached)
      } catch {
        // Stripe did not answer: the plan is not offered until it does.
        continue
      }
    }
    const { price } = cached
    if (!price.active || price.unitAmount === null || price.interval !== INTERVAL[id]) continue
    plans.push({ id, amount: price.unitAmount, currency: price.currency })
  }
  return plans
}

/** Test-only: forget every price. */
export const clearGazettePlansForTest = (): void => cache.clear()
