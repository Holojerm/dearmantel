// POST /api/print/<family>/gazette/<issue>/proof — lays the chosen photos
// out, renders the PDF and keeps it as the proof. Nothing reaches the printer.

import { db } from '@nuxthub/db'

import { findRoomPhoto } from '#layers/room/server/utils/room-photos'
import { readRoomGazetteSoFar } from '#layers/room/server/utils/room-issues'

import { proofRequestSchema } from '../../../../../../shared/utils/print-types'
import { makeProof } from '../../../../../utils/gazette-proof'
import { PdfRenderError } from '../../../../../utils/pdf-renderer'
import { postRecipients } from '../../../../../utils/print-recipients'
import {
  printFonts,
  printStore,
  renderPrintPdf,
  requirePoster,
} from '../../../../../utils/print-runtime'

const REFUSALS = {
  'too-old': [409, "Only this month's gazette and last month's can be posted on paper."],
  'not-recipient': [400, 'Choose who it goes to.'],
  'no-address': [409, 'They have no address on file yet. It can be posted once they do.'],
  'no-return-address': [400, 'Add your own address first. It goes on the envelope.'],
  already: [409, 'This gazette has already been posted to that address.'],
  limit: [409, 'This gazette has gone to every household the family may post it to.'],
  'too-large': [413, 'These photos are too large to print together. Leave a few out.'],
  empty: [400, 'Choose at least one photo.'],
} as const

export default defineEventHandler(async (event) => {
  const issueId = getRouterParam(event, 'issue') ?? ''
  const { user, family, limit, open } = await requirePoster(event, issueId)
  // Each proof is a real browser printing a page, and each household has its
  // own: enough for every household once (PRINT_HOUSEHOLDS_OPEN) and again.
  await rateLimit(event, {
    name: 'print-proof',
    limit: 24,
    windowSeconds: 600,
    identifier: user.id,
  })
  const request = await readValidatedBody(event, proofRequestSchema.parse)
  const now = new Date()
  const issue = await readRoomGazetteSoFar(db, family, issueId, now)
  if (!issue) {
    throw createError({ statusCode: 404, message: 'There is no gazette for that month.' })
  }
  try {
    const result = await makeProof(
      db,
      {
        store: printStore,
        render: renderPrintPdf,
        photoKey: async (id) => (await findRoomPhoto(db, family.id, id))?.storageKey ?? null,
        fonts: await printFonts(),
        site: new URL(useRuntimeConfig().public.appUrl).host,
        from: user.name || null,
      },
      user.id,
      issue,
      request,
      {
        limit,
        recipients: (await postRecipients(db, family.id, issue.id, open)).map((one) => one.id),
      },
      now,
    )
    if (result.status !== 'made') {
      const [statusCode, message] = REFUSALS[result.status]
      throw createError({ statusCode, message })
    }
    return result.proof
  } catch (error) {
    if (!(error instanceof PdfRenderError)) throw error
    console.error(JSON.stringify({ kind: 'print_render_failed', code: error.code }))
    throw createError({
      statusCode: 503,
      message:
        error.code === 'busy'
          ? 'The press is busy. Wait a minute, then try again.'
          : 'The proof could not be made. Try again.',
    })
  }
})
