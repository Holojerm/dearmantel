// POST /api/print/<family>/gift/<person>/pages — makes the two pages exactly as
// they would be printed, and keeps them for the giver to read. Nothing reaches
// the printer.

import { db } from '@nuxthub/db'

import { findRoomPhoto } from '#layers/room/server/utils/room-photos'

import { NOTE_GONE, requireGiftNote } from '../../../../../utils/gift-access'
import { makeGiftPages } from '../../../../../utils/gift-notes'
import { PdfRenderError } from '../../../../../utils/pdf-renderer'
import { printFonts, printStore, renderPrintPdf } from '../../../../../utils/print-runtime'

const REFUSALS = {
  gone: NOTE_GONE,
  'no-photo': {
    statusCode: 409,
    message: 'That photo is no longer in the room. Choose another, or none.',
  },
  'too-long': {
    statusCode: 422,
    message: 'That is more than fits on the page. Take out a line or two.',
  },
} as const

export default defineEventHandler(async (event) => {
  const { user, family, note } = await requireGiftNote(event)
  const { appUrl, supportEmail } = useRuntimeConfig(event).public
  // Each one is a real browser printing a page.
  await rateLimit(event, {
    name: 'gift-pages',
    limit: 12,
    windowSeconds: 600,
    identifier: user.id,
  })
  try {
    const result = await makeGiftPages(
      db,
      {
        store: printStore,
        render: renderPrintPdf,
        photo: async (id) => {
          const photo = await findRoomPhoto(db, family.id, id)
          return photo && { key: photo.storageKey, width: photo.width, height: photo.height }
        },
        document: {
          giverName: user.name || 'Someone in your family',
          familyName: family.name,
          site: new URL(appUrl).host,
          support: supportEmail,
          fonts: await printFonts(),
        },
      },
      note,
    )
    if (result !== 'made') throw createError(REFUSALS[result])
    return { ok: true }
  } catch (error) {
    if (!(error instanceof PdfRenderError)) throw error
    console.error(JSON.stringify({ kind: 'gift_pages_failed', code: error.code }))
    throw createError({
      statusCode: 503,
      message:
        error.code === 'busy'
          ? 'The press is busy. Wait a minute, then try again.'
          : 'The pages could not be made. Try again.',
    })
  }
})
