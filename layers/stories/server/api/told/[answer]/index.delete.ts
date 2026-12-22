// DELETE /api/told/<answer> — take back what you told, in a family or after leaving it.

import { requireMine } from '../../../utils/story-access'
import { takeItAway } from '../../../utils/story-telling'

export default defineEventHandler(async (event) => takeItAway(await requireMine(event)))
