// PUT /api/print/<family>/return-address — the person's own address, printed
// on the envelope as where it came from. One per person, whichever family.

import { db } from '@nuxthub/db'

import { postalAddressSchema } from '../../../../shared/utils/print-types'
import { refuseAddress } from '../../../utils/print-address-errors'
import { saveReturnAddress } from '../../../utils/print-addresses'
import { requirePoster } from '../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { user, provider } = await requirePoster(event)
  await rateLimit(event, {
    name: 'print-address',
    limit: 30,
    windowSeconds: 3600,
    identifier: user.id,
  })
  const input = await readValidatedBody(event, postalAddressSchema.parse)
  return refuseAddress(() => saveReturnAddress(db, provider, user.id, input))
})
