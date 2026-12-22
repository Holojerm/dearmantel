// DELETE /api/print/<family>/people/<person> — takes away someone who only gets
// post, their address and any note not yet posted. Not while a gazette is paid
// for them: that is cancelled first, on the gazette page.

import { db } from '@nuxthub/db'

import { gazetteRecipients } from '#layers/room/server/utils/room-gazette-post'
import { mayChangePostPerson } from '#layers/room/server/utils/room-post-people'

import { removePostPerson } from '../../../../../utils/post-person-joins'
import { printStore, requirePrintRoom } from '../../../../../utils/print-runtime'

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
  await removePostPerson(db, printStore, id)
  return { removed: true }
})
