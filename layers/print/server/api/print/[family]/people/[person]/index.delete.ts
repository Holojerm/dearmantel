// DELETE /api/print/<family>/people/<person> — takes away someone who only gets
// post, their address and any note not yet posted. Not while a gazette is paid
// for them: that is cancelled first, on the gazette page.

import { db } from '@nuxthub/db'

import { gazetteRecipients } from '#layers/room/server/utils/room-gazette-post'
import { findPostPerson, mayChangePostPerson } from '#layers/room/server/utils/room-post-people'

import { removePostPerson } from '../../../../../utils/post-person-joins'
import { printStore, requirePrintRoom } from '../../../../../utils/print-runtime'

const CHECKOUT_OPEN_MS = 24 * 60 * 60 * 1000

export default defineEventHandler(async (event) => {
  const { user, family } = await requirePrintRoom(event)
  const id = getRouterParam(event, 'person') ?? ''
  if (!(await mayChangePostPerson(db, family.id, id, user.id))) {
    throw createError({ statusCode: 404, message: 'That is not someone you added.' })
  }
  if ((await gazetteRecipients(db, family.id)).includes(id)) {
    throw createError({
      statusCode: 409,
      message: 'A gazette is paid for them. Cancel it first, on the gazette page.',
    })
  }
  // Stripe's page can still be paid for a day after it was opened, and a payment
  // for nobody would have to be found and refunded by hand.
  const person = await findPostPerson(db, family.id, id)
  if (person?.checkoutAt && Date.now() - person.checkoutAt.getTime() < CHECKOUT_OPEN_MS) {
    throw createError({
      statusCode: 409,
      message: `A payment for ${person.name} was started in the last day and may still go through. Try again tomorrow.`,
    })
  }
  await removePostPerson(db, printStore, id)
  return { removed: true }
})
