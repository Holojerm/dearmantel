// GET /api/room/<family>/stories/<book>/answers/<answer>/parts/<part> — play it.

import { requireAnswer } from '../../../../../../../../../utils/story-access'
import { playPart } from '../../../../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => playPart(event, await requireAnswer(event)))
