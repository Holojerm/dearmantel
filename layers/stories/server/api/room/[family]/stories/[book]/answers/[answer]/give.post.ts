// POST /api/room/<family>/stories/<book>/answers/<answer>/give — the family can hear it from now on.

import { requireOpenAnswer } from '../../../../../../../utils/story-access'
import { giveToFamily } from '../../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => giveToFamily(await requireOpenAnswer(event)))
