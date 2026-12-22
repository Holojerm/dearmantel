// GET /api/room/<family>/stories/<book> — one person's answers, as this member
// may see them, and what this member began recording and has not finished.

import { db } from '@nuxthub/db'

import type { StoryBookPage } from '../../../../../../shared/utils/story-types'
import { requireBook } from '../../../../../utils/story-access'
import { unfinished } from '../../../../../utils/story-answers'
import { bookView } from '../../../../../utils/story-books'
import { storyTranscriber } from '../../../../../utils/story-runtime'
import { answerViews } from '../../../../../utils/story-shelf'
import { toldViews } from '../../../../../utils/story-tell'

export default defineEventHandler(async (event): Promise<StoryBookPage> => {
  const { user, family, book, who } = await requireBook(event)
  return {
    family: { id: family.id, name: family.name, closed: family.closed },
    book: await bookView(db, book, user.id),
    answers: await answerViews(db, book, { userId: user.id }),
    unfinished: await toldViews(db, await unfinished(db, book.id, who, new Date())),
    machine: storyTranscriber(event) !== null,
  }
})
