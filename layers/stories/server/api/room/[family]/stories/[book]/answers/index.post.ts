// POST /api/room/<family>/stories/<book>/answers — begin recording, once the
// person has pressed "Yes, record me". Nobody hears it until it is given.

import { requireTeller } from '../../../../../../utils/story-access'
import { startTelling, startTellingSchema } from '../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => {
  const { book, who } = await requireTeller(event)
  return startTelling(event, book, who, await readValidatedBody(event, startTellingSchema.parse))
})
