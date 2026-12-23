// POST /api/room/<family>/stories/<book>/answers/page — a photograph of a page
// they wrote, as a form: `file` (a JPEG the browser already redrew, which drops
// where it was taken), `width`, `height`, `toldOn` and perhaps `questionId`.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { STORY_PAGE_BYTES_MAX } from '../../../../../../../shared/utils/story-types'
import { requireTeller } from '../../../../../../utils/story-access'
import { addPage, startAnswer } from '../../../../../../utils/story-answers'
import { storyStore } from '../../../../../../utils/story-runtime'
import { toldOnSchema } from '../../../../../../utils/story-telling'

const edge = z.coerce.number().int().min(1).max(4096)
const fieldsSchema = z.object({
  width: edge,
  height: edge,
  toldOn: toldOnSchema,
  questionId: z.string().uuid().optional(),
})
const NOT_A_PAGE = () =>
  createError({ statusCode: 400, message: 'That is not a photo we can read. Try another.' })

export default defineEventHandler(async (event) => {
  const { book, who } = await requireTeller(event)
  if (Number(getHeader(event, 'content-length') ?? 0) > STORY_PAGE_BYTES_MAX + 16_384) {
    throw createError({ statusCode: 413, message: 'That photo is too large.' })
  }
  const form = await readFormData(event).catch(() => null)
  const file = form?.get('file')
  const fields = fieldsSchema.safeParse({
    width: form?.get('width'),
    height: form?.get('height'),
    toldOn: form?.get('toldOn'),
    questionId: form?.get('questionId') || undefined,
  })
  if (!file || typeof file === 'string' || !fields.success) throw NOT_A_PAGE()
  if (file.size > STORY_PAGE_BYTES_MAX) {
    throw createError({ statusCode: 413, message: 'That photo is too large.' })
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw NOT_A_PAGE()
  const { width, height, toldOn, questionId = null } = fields.data
  const now = new Date()
  const result = await startAnswer(db, book, who, { questionId, kind: 'page', toldOn }, now)
  if (result.status !== 'started') {
    throw createError({ statusCode: 404, message: 'That question is not there any more.' })
  }
  await addPage(db, storyStore, result.answer, { bytes, width, height }, now)
  setResponseStatus(event, 201)
  return { id: result.answer.id }
})
