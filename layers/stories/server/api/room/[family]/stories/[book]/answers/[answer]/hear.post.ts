// POST /api/room/<family>/stories/<book>/answers/<answer>/hear — have a machine
// write down a recording, when somebody asks for it. Only what nobody has
// written down, and only where it is switched on.

import { db } from '@nuxthub/db'

import { logEvent } from '#server/utils/log'

import { requireOpenAnswer } from '../../../../../../../utils/story-access'
import { partsOf } from '../../../../../../../utils/story-answers'
import { storyStore, storyTranscriber } from '../../../../../../../utils/story-runtime'
import { hear } from '../../../../../../../utils/story-transcriber'
import { wordsOf, writeHeard } from '../../../../../../../utils/story-words'

export default defineEventHandler(async (event) => {
  const { family, answer } = await requireOpenAnswer(event)
  const transcribe = storyTranscriber(event)
  if (!transcribe) {
    throw createError({ statusCode: 503, message: 'This has to be written down by hand.' })
  }
  if (answer.state !== 'given' || answer.kind !== 'voice') {
    throw createError({ statusCode: 404, message: 'That is not here any more.' })
  }
  if ((await wordsOf(db, answer.id)).length) {
    throw createError({ statusCode: 409, message: 'Somebody has written this down already.' })
  }
  await rateLimit(event, {
    name: 'story-hear',
    limit: 20,
    windowSeconds: 24 * 60 * 60,
    identifier: family.id,
  })
  const parts = await partsOf(db, answer.id)
  const sentences = await hear(storyStore, parts, transcribe).catch((error: unknown) => {
    logEvent('error', 'story_transcribe_failed', { error: String(error) })
    return null
  })
  if (!sentences) {
    throw createError({ statusCode: 502, message: 'That could not be written down. Try again.' })
  }
  await writeHeard(db, answer, sentences, new Date())
  return { ok: true }
})
