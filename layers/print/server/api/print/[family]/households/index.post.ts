// POST /api/print/<family>/households — a household a gazette can go to.
// The address is checked with the printer before it is kept.

import { db } from '@nuxthub/db'

import { postalAddressSchema } from '../../../../../shared/utils/print-types'
import { refuseAddress } from '../../../../utils/print-address-errors'
import { saveHousehold } from '../../../../utils/print-addresses'
import { requirePoster } from '../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { user, family, provider } = await requirePoster(event)
  await rateLimit(event, {
    name: 'print-address',
    limit: 30,
    windowSeconds: 3600,
    identifier: user.id,
  })
  const input = await readValidatedBody(event, postalAddressSchema.parse)
  const result = await refuseAddress(() => saveHousehold(db, provider, user.id, family.id, input))
  setResponseStatus(event, 201)
  return result
})
