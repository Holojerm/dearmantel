// GET /api/told — what this person told as themself, in every family, whether or
// not they are still in it. Their words stay theirs when they leave.

import { db } from '@nuxthub/db'

import { roomFamily } from '#layers/room/server/utils/room-families'

import type { ToldByMe } from '../../../shared/utils/story-types'
import { toldByMe } from '../../utils/story-answers'
import { requireOpen } from '../../utils/story-access'
import { toldViews } from '../../utils/story-tell'

export default defineEventHandler(async (event): Promise<ToldByMe[]> => {
  requireOpen(event)
  const { user } = await requireUserSession(event)
  const books = new Map<string, Awaited<ReturnType<typeof toldByMe>>>()
  for (const one of await toldByMe(db, user.id)) {
    books.set(one.book.id, [...(books.get(one.book.id) ?? []), one])
  }
  const all: ToldByMe[] = []
  for (const [bookId, told] of books) {
    const family = await roomFamily(db, user.id, told[0]!.book.familyId)
    all.push({
      family: family?.name ?? null,
      to: family ? `/room/${family.id}/stories/${bookId}` : null,
      answers: await toldViews(
        db,
        told.map((one) => one.answer),
      ),
    })
  }
  return all
})
