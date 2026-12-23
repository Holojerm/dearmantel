// POST /api/tell/answers — begin recording, by the printed code, once the person
// has pressed "Yes, record me". Nobody hears it until they give it.

import { startTellingSchema, startTelling } from '../../../utils/story-telling'
import { codeSchema, requireTellCode } from '../../../utils/story-tell'

const bodySchema = startTellingSchema.extend(codeSchema)

export default defineEventHandler(async (event) => {
  const { code, ...input } = await readValidatedBody(event, bodySchema.parse)
  const { book, who } = await requireTellCode(event, code)
  return startTelling(event, book, who, input)
})
