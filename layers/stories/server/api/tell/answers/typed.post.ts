// POST /api/tell/answers/typed — an answer typed on the page, by the printed code.

import { codeSchema, requireTellCode } from '../../../utils/story-tell'
import { giveWriting, typedTellingSchema } from '../../../utils/story-telling'

const bodySchema = typedTellingSchema.extend(codeSchema)

export default defineEventHandler(async (event) => {
  const { code, ...input } = await readValidatedBody(event, bodySchema.parse)
  const { book, who } = await requireTellCode(event, code)
  return giveWriting(event, book, who, input)
})
