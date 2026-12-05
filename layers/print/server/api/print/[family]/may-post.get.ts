// GET /api/print/<family>/may-post — whether this person may post a gazette,
// so a page can offer it only to someone who can.

import { requirePrintRoom } from '../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { limit } = await requirePrintRoom(event)
  return { allowed: limit > 0 }
})
