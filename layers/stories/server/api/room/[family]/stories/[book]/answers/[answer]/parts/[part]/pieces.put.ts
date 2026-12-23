// PUT /api/room/<family>/stories/<book>/answers/<answer>/parts/<part>/pieces?index=<n> — the next few seconds.

import { requireOpenAnswer } from '../../../../../../../../../utils/story-access'
import { keepPiece } from '../../../../../../../../../utils/story-telling'

export default defineEventHandler(async (event) => keepPiece(event, await requireOpenAnswer(event)))
