// POST /api/tell/answers/<answer>/parts — the recorder has started again.

import { requireTelling } from '../../../../../utils/story-access'
import { beginPart } from '../../../../../utils/story-telling'

export default defineEventHandler(async (event) => beginPart(event, await requireTelling(event)))
