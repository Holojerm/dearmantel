// GET /api/room/<family>/stories/<book>/book/inside.pdf, or cover.pdf — the last
// book that was made.

import { db } from '@nuxthub/db'

import { requireBook } from '../../../../../../utils/story-access'
import { latestEdition } from '../../../../../../utils/story-editions'
import { serveStoryFile } from '../../../../../../utils/story-runtime'

export default defineEventHandler(async (event) => {
  const { book } = await requireBook(event)
  const file = getRouterParam(event, 'file')
  const edition =
    file === 'inside.pdf' || file === 'cover.pdf' ? await latestEdition(db, book.id) : null
  if (!edition) throw createError({ statusCode: 404, message: 'That book is not here any more.' })
  setHeader(event, 'Content-Disposition', `inline; filename="${file}"`)
  return serveStoryFile(
    event,
    file === 'cover.pdf' ? edition.coverKey : edition.insideKey,
    'application/pdf',
  )
})
