// POST /api/tell/answers/<answer>/give — the family can hear it from now on.

import { requireTelling } from '../../../../utils/story-access'
import { giveToFamily } from '../../../../utils/story-telling'

export default defineEventHandler(async (event) => giveToFamily(await requireTelling(event)))
