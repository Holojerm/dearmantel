// POST /api/room/<family>/stories/<book>/code — another code. The one printed
// before stops working at once.

import { db } from '@nuxthub/db'

import { requireCaretaker } from '../../../../../utils/story-access'
import { changeCode } from '../../../../../utils/story-books'

export default defineEventHandler(async (event) => {
  const { book } = await requireCaretaker(event)
  if (!book.asking) {
    throw createError({ statusCode: 409, message: 'No questions are being asked just now.' })
  }
  return { code: await changeCode(db, book.id) }
})
