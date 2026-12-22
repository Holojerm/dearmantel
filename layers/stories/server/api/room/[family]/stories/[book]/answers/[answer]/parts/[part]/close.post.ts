// POST /api/room/<family>/stories/<book>/answers/<answer>/parts/<part>/close — the recorder has stopped.

import { requireOpenAnswer } from '../../../../../../../../../utils/story-access'
import { endPart } from '../../../../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => endPart(event, await requireOpenAnswer(event)))
