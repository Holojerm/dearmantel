// GET /api/tell/answers/<answer>/parts/<part> — play it.

import { requireTold } from '../../../../../../utils/story-access'
import { playPart } from '../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => playPart(event, await requireTold(event)))
