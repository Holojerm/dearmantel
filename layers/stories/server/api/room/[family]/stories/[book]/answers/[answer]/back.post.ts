// POST /api/room/<family>/stories/<book>/answers/<answer>/back — put back what was taken away.

import { requireOpenAnswer } from '../../../../../../../utils/story-access'
import { putItBack } from '../../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => putItBack(await requireOpenAnswer(event)))
