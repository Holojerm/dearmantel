import { registerCheckoutCompletedHandler } from '#layers/billing/server/utils/checkout-completed'

import { registerRoomExtensions } from '../utils/room-extensions'
import { gazetteCheckoutCompleted } from '../utils/room-gazette-checkout'

export default defineNitroPlugin(() => {
  registerRoomExtensions()
  // A paid checkout for a family's gazette: keep the household it is posted to.
  registerCheckoutCompletedHandler('room-gazette', async ({ db, checkout }) => {
    await gazetteCheckoutCompleted(db, checkout)
  })
})
