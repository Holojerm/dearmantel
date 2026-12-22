// DELETE /api/room/<family>/stories/<book>/answers/<answer> — take it away: for good if nobody has heard it yet.

import { requireAnswer } from '../../../../../../../utils/story-access'
import { takeItAway } from '../../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => takeItAway(await requireAnswer(event)))
