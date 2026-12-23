// POST /api/tell/answers/<answer>/parts/<part>/close — the recorder has stopped.

import { requireTelling } from '../../../../../../utils/story-access'
import { endPart } from '../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => endPart(event, await requireTelling(event)))
