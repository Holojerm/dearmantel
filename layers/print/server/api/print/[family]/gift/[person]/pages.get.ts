// GET /api/print/<family>/gift/<person>/pages — the note's two pages, to the
// giver and nobody else. These are the bytes the printer will get, and opening
// them is what lets the giver say they are right. They may also print them at
// home.

import { db } from '@nuxthub/db'

import { requireGiftNote } from '../../../../../utils/gift-access'
import { readGiftPages } from '../../../../../utils/gift-notes'
import { printStore } from '../../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { note } = await requireGiftNote(event)
  const pdf = await readGiftPages(db, printStore, note, new Date())
  if (!pdf)
    throw createError({ statusCode: 404, message: 'Those pages are gone. Make them again.' })
  setHeader(event, 'Content-Type', 'application/pdf')
  setHeader(event, 'Cache-Control', 'private, no-store')
  setHeader(event, 'Content-Disposition', 'inline; filename="note.pdf"')
  return pdf
})
