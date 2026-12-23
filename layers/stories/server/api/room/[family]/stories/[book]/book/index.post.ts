// POST /api/room/<family>/stories/<book>/book — makes the book's pages and its
// cover exactly as they would be printed, and keeps them a week to be read.
// Nothing is ordered and nothing reaches a printer.

import { db } from '@nuxthub/db'
import * as tables from '@nuxthub/db/schema'
import { eq } from 'drizzle-orm'

import { localParts } from '#layers/post/shared/utils/calendar'
import { PdfRenderError } from '#layers/print/server/utils/pdf-renderer'
import { printFonts } from '#layers/print/server/utils/print-runtime'
import { logEvent } from '#server/utils/log'

import { requireBook } from '../../../../../../utils/story-access'
import { makeBook } from '../../../../../../utils/book-make'
import { gatherBook, keepEdition } from '../../../../../../utils/story-editions'
import { bookPrinter, renderBookPdf, storyStore } from '../../../../../../utils/story-runtime'

export default defineEventHandler(async (event) => {
  const { user, family, book } = await requireBook(event)
  // Each one is a browser laying out a whole book, three times.
  await rateLimit(event, {
    name: 'story-book',
    limit: 6,
    windowSeconds: 60 * 60,
    identifier: family.id,
  })
  const gathered = await gatherBook(db, storyStore, book)
  if (gathered.status !== 'ready') {
    throw gathered.status === 'nothing'
      ? createError({
          statusCode: 409,
          message: 'There is nothing to print yet. Somebody has to write down an answer first.',
        })
      : createError({
          statusCode: 413,
          message: 'The photos are too large together for one book. Take some out.',
        })
  }
  const { appUrl } = useRuntimeConfig(event).public
  const now = new Date()
  // The day in the book is the day it is for whoever makes it.
  const [lives] = await db
    .select({ zone: tables.postalProfiles.timeZone })
    .from(tables.postalProfiles)
    .where(eq(tables.postalProfiles.userId, user.id))
  try {
    const files = await makeBook(
      {
        name: book.name,
        familyName: family.name,
        title: book.title || `What ${book.name} Told Us`,
        dedication: book.dedication || null,
        frontispiece: gathered.frontispiece,
        chapters: gathered.chapters,
        madeOn: lives ? localParts(now, lives.zone).date : now.toISOString().slice(0, 10),
        site: new URL(appUrl).host,
      },
      bookPrinter.spec,
      { render: renderBookPdf, fonts: await printFonts() },
    )
    const edition = await keepEdition(db, storyStore, book, files, gathered.answers, user.id, now)
    if (!edition) {
      throw createError({
        statusCode: 409,
        message: 'An answer was taken away while the pages were being made. Make them again.',
      })
    }
    return { id: edition.id, pages: edition.pages }
  } catch (error) {
    if (!(error instanceof PdfRenderError)) throw error
    logEvent('error', 'story_book_failed', { code: error.code })
    throw createError({
      statusCode: 503,
      message:
        error.code === 'busy'
          ? 'The press is busy. Wait a minute, then try again.'
          : 'The book could not be made. Try again.',
    })
  }
})
