// POST /api/room/<family>/stories/<book>/answers/typed — an answer in writing. By
// the person themself it is their words as they stand; typed by somebody else
// for them it says so.

import { requireTeller } from '../../../../../../utils/story-access'
import { giveWriting, typedTellingSchema } from '../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => {
  const { book, who } = await requireTeller(event)
  return giveWriting(event, book, who, await readValidatedBody(event, typedTellingSchema.parse))
})
