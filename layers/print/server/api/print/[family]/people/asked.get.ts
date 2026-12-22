// GET /api/print/<family>/people/asked — whether someone in the family says that
// this member is a person the gazette is posted to.

import { db } from '@nuxthub/db'

import { joinQuestions } from '../../../../utils/post-person-joins'
import { requirePrintRoom } from '../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { user, family } = await requirePrintRoom(event)
  return await joinQuestions(db, family.id, user.id)
})
