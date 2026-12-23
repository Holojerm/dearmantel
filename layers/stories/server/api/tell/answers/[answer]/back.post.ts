// POST /api/tell/answers/<answer>/back — put back what was taken away.

import { requireTelling } from '../../../../utils/story-access'
import { putItBack } from '../../../../utils/story-telling'

export default defineEventHandler(async (event) => putItBack(await requireTelling(event)))
