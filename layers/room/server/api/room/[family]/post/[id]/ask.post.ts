// POST /api/room/<family>/post/<household>/ask — the person who pays for a
// household asks another member of the family to pay for it instead. That
// member gets one email with one button to the gazette page, where "Pay for
// this myself" is. Nothing changes unless they press it and pay.
//
// The body names the member. The server checks that the caller pays for the
// household, that the member is in the family now, and that the household can
// be taken over at all, so nobody is asked for something they would be
// refused. A few asks a day per payer: enough to ask twice, too few to pester.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { emailBranding } from '#server/utils/email-templates'
import { gazetteTakeoverAskEmail } from '#server/utils/email-templates-takeover'
import { rateLimit } from '#server/utils/rate-limit'

import { requireRoom } from '../../../../../utils/room-access'
import { roomMembers } from '../../../../../utils/room-families'
import { gazetteHouseholdsPaidBy } from '../../../../../utils/room-gazette-post'
import { planGazetteTakeover } from '../../../../../utils/room-gazette-takeover'
import { gazetteNames, mailGazetteMember } from '../../../../../utils/room-gazette-takeover-deps'

const bodySchema = z.object({ member: z.string().min(1).max(128) })

const ASK_LIMIT = { name: 'room-gazette-ask', limit: 5, windowSeconds: 24 * 60 * 60 } as const

export default defineEventHandler(async (event) => {
  const { user, family } = await requireRoom(event)
  const { member } = await readValidatedBody(event, bodySchema.parse)
  const id = getRouterParam(event, 'id')
  const household = (await gazetteHouseholdsPaidBy(db, family.id, user.id)).find(
    (mine) => mine.id === id,
  )
  if (!household) {
    throw createError({ statusCode: 404, message: 'That is not a gazette you pay for.' })
  }
  const names = await gazetteNames(db, family.id)
  // A member, who has an account to pay from, and not someone who only gets post.
  const asked = (await roomMembers(db, family.id)).find((one) => one.id === member)?.name
  if (!asked || member === user.id || family.closed) {
    throw createError({ statusCode: 400, message: 'Choose someone else in this family.' })
  }
  const plan = await planGazetteTakeover(db, {
    familyId: family.id,
    householdId: household.id,
    userId: member,
    now: Date.now(),
  })
  if (!plan.ok) {
    throw createError({
      statusCode: 409,
      message:
        plan.reason === 'taken'
          ? 'Someone is already taking over paying for this gazette.'
          : plan.reason === 'too-soon'
            ? 'What you paid for runs out too soon to change who pays before it does. Ask after that day.'
            : 'This gazette is not running, so there is nothing to take over.',
    })
  }
  await rateLimit(event, { ...ASK_LIMIT, identifier: user.id })

  const brand = emailBranding()
  const sent = await mailGazetteMember(
    db,
    member,
    () =>
      gazetteTakeoverAskEmail(brand, {
        name: asked,
        from: names.get(user.id) ?? user.name,
        familyName: family.name,
        recipient: (household.forUser && names.get(household.forUser)) || 'a household',
        day: plan.startsAt,
        url: `${brand.appUrl}/room/${family.id}/gazette/post`,
      }),
    'ask',
  )
  if (!sent) throw createError({ statusCode: 502, message: 'That did not work. Try again.' })
  return { ok: true, asked }
})
