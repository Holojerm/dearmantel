// PUT /api/tell/answers/<answer>/parts/<part>/pieces?index=<n> — the next few seconds.

import { requireTelling } from '../../../../../../utils/story-access'
import { keepPiece } from '../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => keepPiece(event, await requireTelling(event)))
