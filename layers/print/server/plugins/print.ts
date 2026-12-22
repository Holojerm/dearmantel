import { isNotNull } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { registerGazetteAddressBook } from '#layers/room/server/utils/room-gazette-addresses'
import { keepPostPeopleWith } from '#layers/room/server/utils/room-post-people'

import {
  addressShared,
  addressStates,
  addressView,
  findAddress,
  typedAddresses,
} from '../utils/print-addresses'
import { registerPrintExtensions } from '../utils/print-extensions'
import { mayPostTo } from '../utils/print-refusals'
import { printStore } from '../utils/print-runtime'

export default defineNitroPlugin(() => {
  registerPrintExtensions(printStore)
  // Someone a note is being written to is kept while it is.
  keepPostPeopleWith((db) =>
    db
      .select({ id: tables.giftNotes.recipientId })
      .from(tables.giftNotes)
      .where(isNotNull(tables.giftNotes.recipientId)),
  )
  // The room's gazette page names the state each member's address is in, and
  // shows a person their own and a payer the ones they may still correct. The
  // addresses stay here.
  registerGazetteAddressBook({
    states: addressStates,
    async own(db, userId) {
      const row = await findAddress(db, userId)
      return row ? addressView(row) : null
    },
    typed: typedAddresses,
    shared: addressShared,
    async mayPost(db, userId) {
      const row = await findAddress(db, userId)
      return !!row && mayPostTo(db, row)
    },
    async knownTo(db, personId, userId) {
      const row = await findAddress(db, personId)
      return personId === userId || row?.typedBy === userId
    },
  })
})
