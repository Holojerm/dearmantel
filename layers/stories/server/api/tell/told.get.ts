// GET /api/tell/told — what was told on this device with a code that no longer
// works. Changing the code, or asking no more, must not take away anyone's way
// to take their words back. While a code works, the page is where to ask, since
// one tablet may be used by several people.

import { db } from '@nuxthub/db'

import type { ToldView } from '../../../shared/utils/story-types'
import { requireOpen, tellFamily, tellKey } from '../../utils/story-access'
import { codeStands, toldOnDevice } from '../../utils/story-answers'
import { toldViews } from '../../utils/story-tell'

export default defineEventHandler(async (event): Promise<ToldView[]> => {
  requireOpen(event)
  await rateLimit(event, { name: 'tell-told', limit: 60, windowSeconds: 600 })
  setHeader(event, 'Cache-Control', 'private, no-store')
  const key = tellKey(event)
  if (!key) return []
  const left = []
  for (const { answer, book } of await toldOnDevice(db, key, new Date())) {
    const family = codeStands(answer, book) ? await tellFamily(book.familyId) : null
    if (!family || family.closed) left.push(answer)
  }
  return toldViews(db, left)
})
