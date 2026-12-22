// GET /api/room/<family>/stories/<book>/copy — what "Keep a copy" needs: every
// answer the family has, with its recordings to fetch and every version of its
// words. The copy itself is put together on their device.

import { db } from '@nuxthub/db'

import type { StoryCopy } from '../../../../../../shared/utils/story-copy'
import { requireBook } from '../../../../../utils/story-access'
import { partsOf } from '../../../../../utils/story-answers'
import { answerViews } from '../../../../../utils/story-shelf'
import { wordsOf } from '../../../../../utils/story-words'

export default defineEventHandler(async (event): Promise<StoryCopy> => {
  const { user, family, book } = await requireBook(event)
  const views = (await answerViews(db, book, { userId: user.id })).filter((view) => !view.away)
  const answers: StoryCopy['answers'] = []
  for (const view of views.reverse()) {
    const parts = await partsOf(db, view.id)
    const versions = await wordsOf(db, view.id)
    answers.push({
      id: view.id,
      question: view.question,
      askedBy: view.askedBy,
      kind: view.kind,
      how: view.how,
      by: view.by,
      toldOn: view.toldOn,
      page: view.page,
      parts: parts.map(({ id, type, seconds }) => ({ id, type, seconds })),
      words: versions.map(({ version, source, checkedAt, sentences }) => ({
        version,
        source,
        checked: checkedAt !== null,
        sentences,
      })),
    })
  }
  return { family: family.name, name: book.name, answers }
})
