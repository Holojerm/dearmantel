// What the gazette by post costs, read from Stripe so the page shows what
// Checkout will charge. A plan is offered only when its price id is set, the
// price is active, and it bills at the interval the plan says: a yearly price
// pasted into the monthly variable is not sold as "a month".
//
// Two prices a plan (owner, 2026-12-05), billed by who pays. A first household
// pays the plain one. A further household pays the lower one: one started
// while the person paying already pays for a running household in any family,
// or while another household of the same family is running, whoever pays for
// it (room-gazette-post.ts › gazetteFurtherHousehold). So someone with a
// household in each of three families pays the plain price once. The price is
// chosen when the checkout starts and is the subscription's from then on: it
// does not go up if the first household later stops, and a household started
// after every other has stopped pays the plain price. Where no further price
// is set, a further household pays the plain one.

import { retrievePrice, type PriceDetails } from '#layers/billing/server/utils/stripe-api'
import { priceForPlan, type PriceConfig } from '#layers/billing/server/utils/stripe-prices'

import type { GazettePlan, GazettePlanId } from '../../shared/utils/room-gazette-post'

export const GAZETTE_PLAN_IDS: readonly GazettePlanId[] = ['monthly', 'yearly']
const INTERVAL: Record<GazettePlanId, PriceDetails['interval']> = {
  monthly: 'month',
  yearly: 'year',
}

/** The suffix of the further-household price keys (`stripePriceMonthlyFurther`). */
export const GAZETTE_FURTHER = 'further'

/** The Stripe price a household started now is charged, or null when the plan is not for sale. */
export function gazettePriceId(
  prices: PriceConfig,
  plan: GazettePlanId,
  further: boolean,
): string | null {
  const lower = further ? priceForPlan(prices, plan, GAZETTE_FURTHER) : null
  return (lower ?? priceForPlan(prices, plan))?.priceId ?? null
}

export const GAZETTE_PRICE_TTL_MS = 10 * 60 * 1000
const cache = new Map<string, { price: PriceDetails; at: number }>()

export interface GazettePlanDeps {
  secretKey: string
  apiBase?: string
  prices: PriceConfig
  /** True for a further household: the lower prices, where they are set. */
  further?: boolean
  fetchPrice?: typeof retrievePrice
  now?: number
}

type PriceDeps = Pick<GazettePlanDeps, 'secretKey' | 'apiBase' | 'fetchPrice' | 'now'>

/** What a price charges, remembered for GAZETTE_PRICE_TTL_MS. Throws when Stripe does not answer. */
export async function gazettePriceDetails(priceId: string, deps: PriceDeps): Promise<PriceDetails> {
  const { secretKey, apiBase, fetchPrice = retrievePrice, now = Date.now() } = deps
  const cached = cache.get(priceId)
  if (cached && now - cached.at <= GAZETTE_PRICE_TTL_MS) return cached.price
  const price = await fetchPrice({ secretKey, apiBase, priceId })
  cache.set(priceId, { price, at: now })
  return price
}

export async function gazettePlans(deps: GazettePlanDeps): Promise<GazettePlan[]> {
  const { secretKey, prices, further = false } = deps
  if (!secretKey) return []
  const plans: GazettePlan[] = []
  for (const id of GAZETTE_PLAN_IDS) {
    const priceId = gazettePriceId(prices, id, further)
    if (!priceId) continue
    let price: PriceDetails
    try {
      price = await gazettePriceDetails(priceId, deps)
    } catch {
      // Stripe did not answer: the plan is not offered until it does.
      continue
    }
    if (!price.active || price.unitAmount === null || price.interval !== INTERVAL[id]) continue
    plans.push({ id, amount: price.unitAmount, currency: price.currency })
  }
  return plans
}

/**
 * What the page shows: the plans a household started now would be charged,
 * whether those are the lower prices, and, for a first household, what a
 * further one would cost where that is less.
 */
export async function gazetteOffer(
  deps: GazettePlanDeps & { further: boolean },
): Promise<{ plans: GazettePlan[]; further: boolean; furtherPlans: GazettePlan[] }> {
  const first = await gazettePlans({ ...deps, further: false })
  const later = await gazettePlans({ ...deps, further: true })
  const lower = later.filter((plan) => {
    const plain = first.find((other) => other.id === plan.id)
    return plain !== undefined && plan.amount < plain.amount
  })
  if (!deps.further) return { plans: first, further: false, furtherPlans: lower }
  return { plans: later, further: lower.length > 0, furtherPlans: [] }
}

/** Test-only: forget every price. */
export const clearGazettePlansForTest = (): void => cache.clear()
