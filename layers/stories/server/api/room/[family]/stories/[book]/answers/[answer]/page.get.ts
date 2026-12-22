// GET /api/room/<family>/stories/<book>/answers/<answer>/page — the photograph of
// the page they wrote.

import { requireAnswer } from '../../../../../../../utils/story-access'
import { serveStoryFile } from '../../../../../../../utils/story-runtime'

export default defineEventHandler(async (event) => {
  const { answer } = await requireAnswer(event)
  if (!answer.pageKey || answer.state !== 'given') {
    throw createError({ statusCode: 404, message: 'That is not here any more.' })
  }
  return serveStoryFile(event, answer.pageKey, 'image/jpeg')
})
