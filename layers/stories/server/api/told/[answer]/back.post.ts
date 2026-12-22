// POST /api/told/<answer>/back — give it to them after all.

import { requireMine } from '../../../utils/story-access'
import { putItBack } from '../../../utils/story-telling'

export default defineEventHandler(async (event) => putItBack(await requireMine(event)))
