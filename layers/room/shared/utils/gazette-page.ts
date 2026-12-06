// The public /gazette page's questions and its Product node, from one source,
// so the FAQPage JSON-LD can only describe questions the page renders
// (.claude/docs/seo.md). Prices come from Stripe through GET
// /api/gazette/prices: with no price for sale, the page names no price and
// emits no Offer.

import type { FaqItem, JsonLdNode, SiteContext } from '#shared/utils/schema'
import { SCHEMA_IDS } from '#shared/utils/schema'

import { gazettePrice, type GazettePlan } from './room-gazette-post'

/** What the gazette by post costs today, as GET /api/gazette/prices says. */
export interface GazettePrices {
  /** A first household. Empty = not for sale. */
  plans: GazettePlan[]
  /** A further household of the same family, where that costs less. */
  furtherPlans: GazettePlan[]
}

export const GAZETTE_PAGE_PATH = '/gazette'

const LENGTH = { monthly: 'month', yearly: 'year' } as const

/** "$9 a month or $90 a year", or '' when nothing is for sale. */
export function gazettePriceLine(plans: GazettePlan[]): string {
  return plans.map((plan) => `${gazettePrice(plan)} a ${LENGTH[plan.id]}`).join(' or ')
}

export function gazetteFaq(prices: GazettePrices): FaqItem[] {
  const onSale = prices.plans.length > 0
  const price = gazettePriceLine(prices.plans)
  const further = gazettePriceLine(prices.furtherPlans)
  return [
    {
      question: 'What is the gazette by post?',
      answer:
        'A printed paper of the photos your family put in its family room that month, with their captions and where everyone said they were. It is posted in an envelope to a grandparent, or to anyone else in the family, once a month.',
    },
    {
      question: 'Does Grandma need a smartphone or a computer?',
      answer:
        'Only once. She joins the family from an emailed invitation, so the gazette has someone to be addressed to, and someone can do that with her. After that it comes in the post, and there is nothing for her to open but the envelope.',
    },
    {
      question: 'How does it arrive?',
      answer:
        'Lob, a printing and mail company, prints it in colour on US Letter paper, both sides, folds it into an envelope and posts it First Class. The return address is that of whoever in the family posts it, so it arrives as post from family.',
    },
    {
      question: 'Where can it be posted?',
      answer:
        'To addresses in the United States, from a return address in the United States. Each address gets one copy of an issue.',
    },
    {
      question: 'Which month does it cover?',
      answer:
        'Someone in the family chooses the photos and their order, reads the exact pages as a proof, and posts it. This month’s gazette can go before the month is over, with the photos chosen at that moment, and last month’s can still go. Nothing older is posted.',
    },
    {
      question: 'Can more than one household get it?',
      answer: onSale
        ? `Yes. Each household in the family can get its own copy. A further household of the same family costs ${further || price}.`
        : 'Yes. Each household in the family can get its own copy, one to each address.',
    },
    ...(onSale
      ? [
          {
            question: 'What does it cost?',
            answer: `${price} for each household it is posted to. It renews until someone stops it, and checkout shows the day and the amount before anyone pays.`,
          },
          {
            question: 'How do we stop it?',
            answer:
              'With one button on the family room’s gazette page, and no questions. A yearly plan gets one email 18 days before it renews.',
          },
        ]
      : []),
    {
      question: 'Who can see our photos?',
      answer:
        'The people in your family. The family room is not end-to-end encrypted, and it says so on every page: the server lays the gazette out, so the photos are not hidden from us the way letters are. To print an issue, Lob gets its pages and the address. The proof is kept a day at most, and the order records which issue went where, never the photos.',
    },
    {
      question: 'Is this the same as Dear Mantel’s letters?',
      answer:
        'No. Letters go to one person or a family, take days to arrive and are end-to-end encrypted, and writing them is free. The gazette belongs to the family room: photos, on paper, once a month.',
    },
  ]
}

/** The gazette as a product with its prices, or null while none is for sale. */
export function gazetteProductSchema(
  site: SiteContext,
  input: { description: string; prices: GazettePrices },
): JsonLdNode | null {
  if (!site.appUrl || input.prices.plans.length === 0) return null
  const url = `${site.appUrl}${GAZETTE_PAGE_PATH}`
  const offer = (plan: GazettePlan, name: string): JsonLdNode => {
    const price = plan.amount / 100
    const priceCurrency = plan.currency.toUpperCase()
    return {
      '@type': 'Offer',
      name,
      price,
      priceCurrency,
      url,
      availability: 'https://schema.org/InStock',
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price,
        priceCurrency,
        referenceQuantity: {
          '@type': 'QuantitativeValue',
          value: 1,
          unitCode: plan.id === 'monthly' ? 'MON' : 'ANN',
        },
      },
    }
  }
  return {
    '@type': 'Product',
    '@id': `${url}#product`,
    name: 'The gazette by post',
    description: input.description,
    url,
    brand: { '@id': `${site.appUrl}/${SCHEMA_IDS.organization}` },
    offers: [
      ...input.prices.plans.map((plan) => offer(plan, `One household, a ${LENGTH[plan.id]}`)),
      ...input.prices.furtherPlans.map((plan) =>
        offer(plan, `Each further household, a ${LENGTH[plan.id]}`),
      ),
    ],
  }
}
