// GET /api/room/<family>/stories — whose stories this family is keeping, and
// who in it could be asked for theirs.

import { db } from '@nuxthub/db'

import { gazettePeople } from '#layers/room/server/utils/room-post-people'

import type { StoriesView } from '../../../../../shared/utils/story-types'
import { requireStoryRoom } from '../../../../utils/story-access'
import { booksOf, bookView } from '../../../../utils/story-books'

export default defineEventHandler(async (event): Promise<StoriesView> => {
  const { user, family } = await requireStoryRoom(event)
  const books = await booksOf(db, family.id)
  const people = await gazettePeople(db, family.id, user.id)
  const told = new Set(books.map((book) => book.tellerId))
  return {
    family: { id: family.id, name: family.name, closed: family.closed },
    books: await Promise.all(books.map((book) => bookView(db, book, user.id))),
    people: people
      .filter((person) => !told.has(person.id))
      .map((person) => ({ ...person, me: person.id === user.id })),
  }
})
