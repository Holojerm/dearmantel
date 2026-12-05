// The billing layer's plan page (layers/billing/app/pages/pricing.vue) reads
// its questions from here. This app removes that page from its routes
// (nuxt.config.ts › pages:extend) and sells from the family room instead, so
// the list is empty; it exists because the layer's page still compiles.

import type { FaqItem } from '#shared/utils/schema'

export const PRICING_FAQ: FaqItem[] = []
