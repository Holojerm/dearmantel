// POST /api/room/<family>/stories/<book>/look-after — take on the questions of
// a book nobody looks after any more.

import { db } from '@nuxthub/db'

import { requireBook } from '../../../../../utils/story-access'
import { lookAfterBook } from '../../../../../utils/story-books'

export default defineEventHandler(async (event) => {
  const { user, book } = await requireBook(event)
  if (!(await lookAfterBook(db, book, user.id))) {
    throw createError({ statusCode: 409, message: 'Somebody looks after these questions already.' })
  }
  return { ok: true }
})
