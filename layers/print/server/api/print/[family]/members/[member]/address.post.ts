// POST /api/print/<family>/members/<member>/address — someone about to pay
// for a member's gazette saves the address it goes to, because the member has
// none (owner, 2026-12-05). It becomes the member's own: they see it and can
// change it, and whoever pays for them later uses it. Refused once they have
// one, so it cannot be used to change or learn an address. The answer is the
// state alone, which is all anyone but the member is told.

import { db } from '@nuxthub/db'

import { roomMembers } from '#layers/room/server/utils/room-families'

import { postalAddressSchema } from '../../../../../../shared/utils/print-types'
import { refuseAddress } from '../../../../../utils/print-address-errors'
import { saveAddressFor } from '../../../../../utils/print-addresses'
import { requirePrinter, requirePrintRoom } from '../../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { user, family } = await requirePrintRoom(event)
  const member = getRouterParam(event, 'member') ?? ''
  if (
    member === user.id ||
    !(await roomMembers(db, family.id)).some((person) => person.id === member)
  ) {
    throw createError({ statusCode: 404, message: 'Choose someone else in this family.' })
  }
  const provider = requirePrinter()
  await rateLimit(event, {
    name: 'print-address',
    limit: 30,
    windowSeconds: 3600,
    identifier: user.id,
  })
  const input = await readValidatedBody(event, postalAddressSchema.parse)
  const { state } = await refuseAddress(() => saveAddressFor(db, provider, member, input))
  setResponseStatus(event, 201)
  return { state }
})
