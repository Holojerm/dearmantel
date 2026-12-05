// PUT /api/print/<family>/address — the person's own address: where a gazette
// paid for them is posted, and the return address on one they post. One per
// person, whichever family; saving another replaces it, and the next gazette
// goes to the new one. Anyone in a family may keep one, paying or not.

import { db } from '@nuxthub/db'

import { postalAddressSchema } from '../../../../shared/utils/print-types'
import { refuseAddress } from '../../../utils/print-address-errors'
import { saveOwnAddress } from '../../../utils/print-addresses'
import { requirePrinter, requirePrintRoom } from '../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { user } = await requirePrintRoom(event)
  const provider = requirePrinter()
  await rateLimit(event, {
    name: 'print-address',
    limit: 30,
    windowSeconds: 3600,
    identifier: user.id,
  })
  const input = await readValidatedBody(event, postalAddressSchema.parse)
  const { address } = await refuseAddress(() => saveOwnAddress(db, provider, user.id, input))
  return address
})
