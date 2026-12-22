// The check every route about one gift note starts with: a signed-in member of
// the family, and someone in it, other than themself, whom a gazette may go to.

import { db } from '@nuxthub/db'
import type { H3Event } from 'nitro/h3'

import { gazettePeople } from '#layers/room/server/utils/room-post-people'

import { findGiftNote } from './gift-notes'
import { requirePrintRoom } from './print-runtime'

export async function requireGiftPerson(event: H3Event) {
  const { user, family } = await requirePrintRoom(event)
  if (family.closed) throw createError({ statusCode: 409, message: 'This family is closed.' })
  const id = getRouterParam(event, 'person') ?? ''
  const person = (await gazettePeople(db, family.id, user.id)).find((one) => one.id === id)
  if (!person || person.id === user.id) {
    throw createError({ statusCode: 404, message: 'Choose someone else in this family.' })
  }
  return { user, family, person }
}

export async function requireGiftNote(event: H3Event) {
  const found = await requireGiftPerson(event)
  const note = await findGiftNote(db, found.user.id, found.family.id, found.person.id)
  if (!note) throw createError({ statusCode: 404, message: 'There is no note to them yet.' })
  return { ...found, note }
}

export const NOTE_GONE = {
  statusCode: 409,
  message: 'The note is with the printer, so it cannot be changed.',
}
