// POST /api/print/<family>/gift/<person>/approve — the giver has read the pages
// and says they may go, by a day or as soon as they can. The note then waits for
// its day and for the gazette to be paid for, in whichever order they come.

import { db } from '@nuxthub/db'

import { giftDaySchema } from '../../../../../../shared/utils/gift-types'
import { NOTE_GONE, requireGiftNote } from '../../../../../utils/gift-access'
import { approveGiftNote, findGiftNote, giftNoteView } from '../../../../../utils/gift-notes'

const REFUSALS = {
  gone: NOTE_GONE,
  unread: { statusCode: 409, message: 'Read the pages first. They are what will be printed.' },
  'bad-day': { statusCode: 400, message: 'Choose a day between tomorrow and two months from now.' },
} as const

export default defineEventHandler(async (event) => {
  const { user, family, person, note } = await requireGiftNote(event)
  const { arriveBy } = await readValidatedBody(event, giftDaySchema.parse)
  const now = new Date()
  const result = await approveGiftNote(db, note, arriveBy, now)
  if (result !== 'approved') throw createError(REFUSALS[result])
  const approved = await findGiftNote(db, user.id, family.id, person.id)
  if (!approved) throw createError(NOTE_GONE)
  return giftNoteView(approved, now)
})
