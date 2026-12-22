// PATCH /api/print/<family>/people/<person> — a new name for someone who only
// gets post, from whoever added them or pays for their gazette.

import { db } from '@nuxthub/db'

import { mayChangePostPerson, renamePostPerson } from '#layers/room/server/utils/room-post-people'

import { postPersonSchema } from '../../../../../../shared/utils/gift-types'
import { requirePrintRoom } from '../../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { user, family } = await requirePrintRoom(event)
  const id = getRouterParam(event, 'person') ?? ''
  if (!(await mayChangePostPerson(db, family.id, id, user.id))) {
    throw createError({ statusCode: 404, message: 'That is not someone you added.' })
  }
  const { name } = await readValidatedBody(event, postPersonSchema.parse)
  await renamePostPerson(db, family.id, id, name)
  return { ok: true }
})
