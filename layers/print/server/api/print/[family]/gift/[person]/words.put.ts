// PUT /api/print/<family>/gift/<person>/words — the giver's words, kept as they
// write them. Pages made from the words before are deleted, and nothing goes
// until the pages made from these have been read.

import { db } from '@nuxthub/db'

import { giftWordsSchema } from '../../../../../../shared/utils/gift-types'
import { NOTE_GONE, requireGiftPerson } from '../../../../../utils/gift-access'
import { giftNoteView, writeGiftNote } from '../../../../../utils/gift-notes'
import { printStore } from '../../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { user, family, person } = await requireGiftPerson(event)
  await rateLimit(event, {
    name: 'gift-words',
    limit: 60,
    windowSeconds: 600,
    identifier: user.id,
  })
  const words = await readValidatedBody(event, giftWordsSchema.parse)
  const note = await writeGiftNote(
    db,
    printStore,
    { giverId: user.id, familyId: family.id, recipientId: person.id },
    words,
  )
  if (!note) throw createError(NOTE_GONE)
  return giftNoteView(note, new Date())
})
