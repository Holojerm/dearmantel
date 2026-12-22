// POST /api/print/<family>/members/<member>/address — the address a member's
// gazette goes to, typed by someone else in the family: by anyone about to pay
// for a member who has none (owner, 2026-12-05), and again by whoever pays for
// them, to correct it, until the member saves one themself (owner, 2026-12-19).
// Someone who posts without paying may type it too, and correct the one they
// typed on the same terms. The member may be someone who only gets post: they
// have no account to save one with, so whoever typed it may also correct it
// before anyone pays.
// Refused otherwise, so it cannot be used to change or learn an address that is
// the member's own. The answer is the state alone.

import { db } from '@nuxthub/db'

import { gazettePeople } from '#layers/room/server/utils/room-post-people'

import { postalAddressSchema } from '../../../../../../shared/utils/print-types'
import { refuseAddress } from '../../../../../utils/print-address-errors'
import { saveAddressFor } from '../../../../../utils/print-addresses'
import { requirePrinter, requirePrintRoom } from '../../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { user, family, open } = await requirePrintRoom(event)
  const member = getRouterParam(event, 'member') ?? ''
  if (
    member === user.id ||
    !(await gazettePeople(db, family.id, user.id)).some((person) => person.id === member)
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
  const { state } = await refuseAddress(() =>
    saveAddressFor(db, provider, { familyId: family.id, userId: user.id, open }, member, input),
  )
  setResponseStatus(event, 201)
  return { state }
})
