import { registerCheckoutCompletedHandler } from '#layers/billing/server/utils/checkout-completed'
import { registerBillingOutcomeHandler } from '#server/utils/billing-outcome'
import { registerPublicApiRoutes } from '#server/utils/public-routes'

import { registerRoomExtensions } from '../utils/room-extensions'
import { gazetteCheckoutCompleted } from '../utils/room-gazette-checkout'
import { settleGazetteTakeovers } from '../utils/room-gazette-handover'
import { gazetteTakeoverDeps } from '../utils/room-gazette-takeover-deps'

export default defineNitroPlugin(() => {
  registerRoomExtensions()
  // The public /gazette page shows what the gazette costs to someone signed out.
  registerPublicApiRoutes([{ path: '/api/gazette/prices', methods: ['GET'] }])
  // A paid checkout for a family's gazette: keep the household it is posted
  // to, or, for one that takes over a household, set the hand-over.
  registerCheckoutCompletedHandler('room-gazette', async ({ db, checkout }) => {
    await gazetteCheckoutCompleted(db, checkout, {
      deps: gazetteTakeoverDeps(db, useRuntimeConfig().stripe),
      now: Date.now(),
    })
  })
  // Stripe ended a subscription or took a first charge: if a takeover was
  // waiting on either side of it, hand the household over or call it off.
  registerBillingOutcomeHandler('room-gazette-takeover', async ({ db, event }) => {
    if (!event.event_type.startsWith('subscription.')) return
    await settleGazetteTakeovers(
      db,
      { now: Date.now(), ref: event.data.id, ended: event.event_type === 'subscription.canceled' },
      gazetteTakeoverDeps(db, useRuntimeConfig().stripe),
    )
  })
})
