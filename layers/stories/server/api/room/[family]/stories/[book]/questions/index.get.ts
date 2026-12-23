// GET /api/room/<family>/stories/<book>/questions — what has been asked, what is
// coming, and what else could be. Which subjects to leave alone is not here: a
// question that touches one is simply not among the choices.

import { db } from '@nuxthub/db'

import { runningGazetteRecipients } from '#layers/room/server/utils/room-gazette-post'

import { LIBRARY, mayAsk } from '../../../../../../../shared/utils/questions'
import type { StoryQuestionsPage } from '../../../../../../../shared/utils/story-types'
import { requireBook } from '../../../../../../utils/story-access'
import { bookView } from '../../../../../../utils/story-books'
import { fillQueue, questionViews } from '../../../../../../utils/story-queue'

export default defineEventHandler(async (event): Promise<StoryQuestionsPage> => {
  const { user, family, book } = await requireBook(event)
  if (book.asking && !family.closed) await fillQueue(db, book)
  const questions = await questionViews(db, book)
  const used = new Set(questions.map((one) => one.libraryId))
  return {
    family: { id: family.id, name: family.name, closed: family.closed },
    book: await bookView(db, book, user.id),
    questions,
    choices: LIBRARY.filter((one) => !used.has(one.id) && mayAsk(one, book.care)).map(
      ({ id, theme, ask, help }) => ({ id, theme, ask, help: help ?? null }),
    ),
    posted: (await runningGazetteRecipients(db, family.id)).includes(book.tellerId),
  }
})
