// POST /api/room/<family>/post/<household>/renewal — the person who pays turns
// renewal off (that is cancelling: the gazette comes until the day already
// paid for and nothing more is charged) or back on. One step, no questions.
//
// Not while someone else is set to take over paying: the subscription then
// ends on the hand-over day because of that, and the way to change it is to
// call the takeover off (keep.post.ts), which puts renewal back as it was.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { StripeApiError, setSubscriptionRenewal } from '#layers/billing/server/utils/stripe-api'
import { logEvent } from '#server/utils/log'

import { requireRoom } from '../../../../../utils/room-access'
import { gazetteHouseholdsPaidBy } from '../../../../../utils/room-gazette-post'
import { waitingGazetteTakeover } from '../../../../../utils/room-gazette-takeover'

const bodySchema = z.object({ renew: z.boolean() })

export default defineEventHandler(async (event) => {
  const { user, family } = await requireRoom(event)
  const { renew } = await readValidatedBody(event, bodySchema.parse)
  const id = getRouterParam(event, 'id')
  const household = (await gazetteHouseholdsPaidBy(db, family.id, user.id)).find(
    (mine) => mine.id === id,
  )
  if (!household) {
    throw createError({ statusCode: 404, message: 'That is not a gazette you pay for.' })
  }
  if (household.state === 'ended') {
    throw createError({ statusCode: 409, message: 'That gazette has already ended.' })
  }
  if (await waitingGazetteTakeover(db, household.id)) {
    throw createError({
      statusCode: 409,
      message: 'Someone else pays for this from the day it is paid until. Undo that first.',
    })
  }

  const config = useRuntimeConfig(event)
  try {
    await setSubscriptionRenewal({
      secretKey: config.stripe.secretKey,
      apiBase: config.stripe.apiBase,
      subscriptionId: household.billingRef,
      renew,
    })
  } catch (error) {
    const stripe = error instanceof StripeApiError ? error : null
    logEvent('error', 'gazette_renewal_failed', {
      renew,
      status: stripe?.status ?? 0,
      code: stripe?.code ?? null,
    })
    throw createError({ statusCode: 502, message: 'That did not work. Try again.' })
  }
  return { ok: true, renews: renew, until: household.until }
})
