// POST /api/room/<family>/post/<household>/keep — call off a takeover before
// its day: paying stays with whoever pays now. Either of the two people can,
// in one step, with no questions. The new subscription is cancelled having
// charged nothing, the old one renews again if it was going to, and the other
// person is told by email (room-gazette-handover.ts).

import { db } from '@nuxthub/db'

import { StripeApiError } from '#layers/billing/server/utils/stripe-api'
import { logEvent } from '#server/utils/log'

import { requireRoom } from '../../../../../utils/room-access'
import { undoGazetteTakeover } from '../../../../../utils/room-gazette-handover'
import { gazetteTakeoverDeps } from '../../../../../utils/room-gazette-takeover-deps'

export default defineEventHandler(async (event) => {
  const { user, family } = await requireRoom(event)
  const config = useRuntimeConfig(event)
  let result: Awaited<ReturnType<typeof undoGazetteTakeover>>
  try {
    result = await undoGazetteTakeover(
      db,
      {
        familyId: family.id,
        householdId: getRouterParam(event, 'id') ?? '',
        userId: user.id,
        now: Date.now(),
      },
      gazetteTakeoverDeps(db, config.stripe),
    )
  } catch (error) {
    const stripe = error instanceof StripeApiError ? error : null
    logEvent('error', 'gazette_takeover_undo_failed', {
      status: stripe?.status ?? 0,
      code: stripe?.code ?? null,
    })
    throw createError({ statusCode: 502, message: 'That did not work. Try again.' })
  }
  if (result === 'not-found') {
    throw createError({ statusCode: 404, message: 'Nobody is taking over paying for that.' })
  }
  if (result === 'too-late') {
    throw createError({
      statusCode: 409,
      message: 'The day has come, so who pays has already changed.',
    })
  }
  return { ok: true }
})
