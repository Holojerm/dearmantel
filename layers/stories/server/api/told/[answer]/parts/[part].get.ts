// GET /api/told/<answer>/parts/<part> — play it.

import { requireMine } from '../../../../utils/story-access'
import { playPart } from '../../../../utils/story-telling'

export default defineEventHandler(async (event) => playPart(event, await requireMine(event)))
