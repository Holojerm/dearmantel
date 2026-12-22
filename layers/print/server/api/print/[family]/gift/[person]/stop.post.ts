// POST /api/print/<family>/gift/<person>/stop — stops the note: here while we
// hold it, and at the printer in its first hours. The gazette goes on.

import { db } from '@nuxthub/db'

import { requireGiftNote } from '../../../../../utils/gift-access'
import { stopGiftNote } from '../../../../../utils/gift-notes'
import { PrintProviderError } from '../../../../../utils/print-provider'
import { printProvider } from '../../../../../utils/print-runtime'

export default defineEventHandler(async (event) => {
  const { note } = await requireGiftNote(event)
  try {
    if ((await stopGiftNote(db, printProvider(), note, new Date())) === 'stopped') {
      return { stopped: true }
    }
  } catch (error) {
    if (!(error instanceof PrintProviderError)) throw error
    throw createError({ statusCode: 502, message: 'The printer did not answer. Try again.' })
  }
  throw createError({
    statusCode: 409,
    message: 'It is with the printer and cannot be stopped.',
  })
})
