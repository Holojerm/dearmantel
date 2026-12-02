import { postNow } from '#layers/post/server/utils/clock'
import { registerRoomFamilies } from '#layers/room/server/utils/room-families'

import { createFamily, familiesForRoom, familyMembersForRoom } from '../utils/families'
import { registerLettersExtensions } from '../utils/letters-extensions'

export default defineNitroPlugin(() => {
  registerLettersExtensions()
  // Families live here; the room asks who is in one and learns nothing else.
  // It may start one, and then sends its organiser here to invite the rest.
  registerRoomFamilies({
    membership: async (db, userId, familyId) =>
      (await familiesForRoom(db, userId, familyId))[0] ?? null,
    list: (db, userId) => familiesForRoom(db, userId),
    members: (db, familyId) => familyMembersForRoom(db, familyId),
    start: async (db, userId, name) => {
      const result = await createFamily(db, userId, name, await postNow())
      return result.status === 'created'
        ? { status: 'started', id: result.id, next: `/family/${result.id}` }
        : result
    },
  })
})
