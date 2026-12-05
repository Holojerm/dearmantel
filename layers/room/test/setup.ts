// Resets the room state a test file can leave for the next one in the same worker
// (vitest.config.ts runs files without isolation; test/setup.ts covers core).

import { afterAll } from 'vitest'

import { clearRoomFamiliesForTest } from '../server/utils/room-families'
import { clearGazettePlansForTest } from '../server/utils/room-gazette-plans'

afterAll(() => {
  clearRoomFamiliesForTest()
  clearGazettePlansForTest()
})
