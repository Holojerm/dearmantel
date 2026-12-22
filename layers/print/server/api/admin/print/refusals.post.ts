// POST /api/admin/print/refusals — someone wrote to support and asked that
// nothing more be posted to their address, or changed their mind. It holds for
// every family and every sender. The address itself is not kept, here or in the
// audit row.

import { db } from '@nuxthub/db'
import { z } from 'zod'

import { postalAddressSchema } from '../../../../shared/utils/print-types'
import { PrintProviderError } from '../../../utils/print-provider'
import { allowPostTo, refusePostTo } from '../../../utils/print-refusals'
import { requirePrinter } from '../../../utils/print-runtime'

const bodySchema = z.object({ refuse: z.boolean(), address: postalAddressSchema })

export default defineEventHandler(async (event) => {
  const admin = await requireAdmin(event)
  const { refuse, address } = await readValidatedBody(event, bodySchema.parse)
  const provider = requirePrinter()
  try {
    return await withAudit(
      db,
      {
        actorUserId: admin.id,
        action: refuse ? 'print.post_refused' : 'print.post_allowed',
        targetType: 'address',
        ipHash: await clientIpHash(event),
      },
      async () => {
        const result = await (refuse ? refusePostTo : allowPostTo)(db, provider, address)
        return { refused: refuse, ...result }
      },
    )
  } catch (error) {
    if (!(error instanceof PrintProviderError)) throw error
    throw createError({
      statusCode: 502,
      message: 'The address could not be checked just now. Nothing was changed. Try again.',
    })
  }
})
