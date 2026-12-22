// POST /api/room/<family>/stories/<book>/answers/<answer>/parts — the recorder has started again.

import { requireOpenAnswer } from '../../../../../../../../utils/story-access'
import { beginPart } from '../../../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => beginPart(event, await requireOpenAnswer(event)))
