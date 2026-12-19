import { registerGazetteAddressBook } from '#layers/room/server/utils/room-gazette-addresses'

import { addressStates, addressView, findAddress, typedAddresses } from '../utils/print-addresses'
import { registerPrintExtensions } from '../utils/print-extensions'
import { printStore } from '../utils/print-runtime'

export default defineNitroPlugin(() => {
  registerPrintExtensions(printStore)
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
  })
})
