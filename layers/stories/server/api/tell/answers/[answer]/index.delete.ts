// DELETE /api/tell/answers/<answer> — take it away: for good if nobody has heard it yet.

import { requireTold } from '../../../../utils/story-access'
import { takeItAway } from '../../../../utils/story-telling'

export default defineEventHandler(async (event) => takeItAway(await requireTold(event)))
