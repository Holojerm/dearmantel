// POST /api/room/<family>/stories/<book>/answers/<answer>/words — the words as
// this member heard them, or put right. Nothing before is lost: it is another
// version. With `sentences` left out, it says that they have listened and that
// the words there are the person's own.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import {
  STORY_VERSIONS_MAX,
  storySentencesSchema,
} from '../../../../../../../../shared/utils/story-types'
import { requireOpenAnswer } from '../../../../../../../utils/story-access'
import { checkWords, writeWords } from '../../../../../../../utils/story-words'

const bodySchema = z.object({
  base: z.number().int().min(0).max(STORY_VERSIONS_MAX),
  sentences: storySentencesSchema.optional(),
  checked: z.boolean(),
})
const CHANGED = 'Someone changed these words while you were writing. Copy yours, then look again.'

export default defineEventHandler(async (event) => {
  const { user, book, answer, teller } = await requireOpenAnswer(event)
  await rateLimit(event, {
    name: 'story-words',
    limit: 60,
    windowSeconds: 60 * 60,
    identifier: user.id,
  })
  const { base, sentences, checked } = await readValidatedBody(event, bodySchema.parse)
  const now = new Date()
  if (!sentences) {
    if ((await checkWords(db, answer, base, user.id, now)) !== 'checked') {
      throw createError({ statusCode: 409, message: CHANGED })
    }
    return { version: base }
  }
  const who = { userId: user.id, teller }
  const result = await writeWords(db, answer, who, { base, sentences, checked }, now)
  if (result.status === 'saved') return { version: result.version }
  throw createError(
    result.status === 'theirs'
      ? {
          statusCode: 403,
          message: `${book.name} put some of these words right. Only ${book.name} can change those.`,
        }
      : result.status === 'changed-since'
        ? { statusCode: 409, message: CHANGED }
        : { statusCode: 404, message: 'That is not here any more.' },
  )
})
