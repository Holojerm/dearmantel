// GET /api/room/<family>/stories/<book>/book — what the printed book would hold,
// what the family chose for it, and the last one that was made, to read.

import { db } from '@nuxthub/db'

import type { StoryPrintPage } from '../../../../../../../shared/utils/story-types'
import { requireBook } from '../../../../../../utils/story-access'
import { bookView } from '../../../../../../utils/story-books'
import {
  EDITION_DAYS,
  EMPTY_PLAN,
  inOrder,
  latestEdition,
  planOf,
} from '../../../../../../utils/story-editions'
import { answerViews } from '../../../../../../utils/story-shelf'

export default defineEventHandler(async (event): Promise<StoryPrintPage> => {
  const { user, family, book } = await requireBook(event)
  const plan = book.plan ?? EMPTY_PLAN
  const views = (await answerViews(db, book, { userId: '' })).filter((view) => !view.away)
  const edition = await latestEdition(db, book.id)
  return {
    family: { id: family.id, name: family.name, closed: family.closed },
    book: await bookView(db, book, user.id),
    // An id in it with no answer beside it would say that something was taken back.
    plan: planOf(plan, new Set(views.map((view) => view.id))),
    answers: inOrder(views, plan).map((view) => ({
      id: view.id,
      question: view.question,
      toldOn: view.toldOn,
      kind: view.kind,
      ready: view.kind === 'page' || view.words?.checkedBy != null,
      written: view.words !== null,
    })),
    edition: edition && {
      id: edition.id,
      pages: edition.pages,
      problems: edition.problems,
      madeAt: edition.createdAt.toISOString(),
      until: new Date(edition.createdAt.getTime() + EDITION_DAYS * 86_400_000).toISOString(),
    },
  }
})
