// The public /gazette page: its questions name a price only while one is for
// sale, and its Product node exists only then, priced as numbers.

import { describe, expect, it } from 'vitest'

import { faqSchema, type SiteContext } from '#shared/utils/schema'

import {
  gazetteFaq,
  gazettePriceLine,
  gazetteProductSchema,
  type GazettePrices,
} from '../shared/utils/gazette-page'

const site: SiteContext = {
  appName: 'Dear Mantel',
  appUrl: 'https://dearmantel.com',
  supportEmail: 'support@dearmantel.com',
  legalEntity: 'Holojerm LLC',
}

const none: GazettePrices = { plans: [], furtherPlans: [] }
const onSale: GazettePrices = {
  plans: [
    { id: 'monthly', amount: 900, currency: 'usd' },
    { id: 'yearly', amount: 9000, currency: 'usd' },
  ],
  furtherPlans: [
    { id: 'monthly', amount: 500, currency: 'usd' },
    { id: 'yearly', amount: 5000, currency: 'usd' },
  ],
}

describe('gazette page', () => {
  it('names no price while nothing is for sale', () => {
    const faq = gazetteFaq(none)
    expect(faq.map((item) => item.question)).not.toContain('What does it cost?')
    expect(JSON.stringify(faq)).not.toMatch(/\$\d/)
    expect(gazetteProductSchema(site, { description: 'x', prices: none })).toBeNull()
  })

  it('answers what it costs from the prices on sale', () => {
    expect(gazettePriceLine(onSale.plans)).toBe('$9 a month or $90 a year')
    const cost = gazetteFaq(onSale).find((item) => item.question === 'What does it cost?')
    expect(cost?.answer).toContain('$9 a month or $90 a year')
    const more = gazetteFaq(onSale).find((item) => item.question.startsWith('Can more than one'))
    expect(more?.answer).toContain('$5 a month or $50 a year')
  })

  it('marks up every question it renders, and no other', () => {
    const faq = gazetteFaq(onSale)
    const node = faqSchema(faq) as { mainEntity: { name: string }[] }
    expect(node.mainEntity.map((entry) => entry.name)).toEqual(faq.map((item) => item.question))
  })

  it('prices the Product offers as numbers, a month or a year', () => {
    const node = gazetteProductSchema(site, { description: 'x', prices: onSale }) as {
      url: string
      offers: { price: number; priceCurrency: string; priceSpecification: unknown }[]
    }
    expect(node.url).toBe('https://dearmantel.com/gazette')
    expect(node.offers.map((offer) => offer.price)).toEqual([9, 90, 5, 50])
    expect(node.offers[0]?.priceCurrency).toBe('USD')
    expect(node.offers[1]?.priceSpecification).toMatchObject({
      referenceQuantity: { value: 1, unitCode: 'ANN' },
    })
  })
})
