// Every quarter of an hour: gift notes that are due go to the printer, and
// their givers are told once of anything that keeps one from going
// (../utils/gift-handoff.ts).
//
// Wired like every scheduled task: `SCHEDULED_TASKS` in nuxt.config.ts, on a
// cron already in `[triggers] crons` in wrangler.toml. norandel shares the
// database and runs no crons, so this one posts for both.
//
// Hand-run in dev: curl https://dearmantel.localhost/_nitro/tasks/gift-notes

import { db } from '@nuxthub/db'

import {
  gazetteNames,
  mailGazetteMember,
} from '#layers/room/server/utils/room-gazette-takeover-deps'
import { emailBranding } from '#server/utils/email-templates'
import { giftNoteEmail } from '#server/utils/email-templates-gift'
import { logEvent } from '#server/utils/log'
import { recordOpsEvent } from '#server/utils/ops'

import { dropMissingPhotos, runGiftNotes, type GiftReport } from '../utils/gift-handoff'
import { printProvider, printStore } from '../utils/print-runtime'

export default defineTask<'skipped' | GiftReport>({
  meta: {
    name: 'gift-notes',
    description: 'Hand gift notes that are due to the printer, and follow them',
  },
  async run() {
    const provider = printProvider()
    if (!provider) {
      // A photo deleted from the room leaves the pages it was on all the same.
      await dropMissingPhotos(db, { store: printStore })
      return { result: 'skipped' }
    }
    const brand = emailBranding()
    const report = await runGiftNotes(db, {
      provider,
      store: printStore,
      now: new Date(),
      async tell(note, kind) {
        if (!note.giverId) return false
        const names = await gazetteNames(db, note.familyId, note.giverId)
        const recipient =
          (note.recipientId && names.get(note.recipientId)) || 'someone you gave it to'
        const url =
          kind === 'left'
            ? `${brand.appUrl}/account`
            : `${brand.appUrl}/room/${note.familyId}/gift?for=${note.recipientId ?? ''}`
        return mailGazetteMember(
          db,
          note.giverId,
          (to) => giftNoteEmail(brand, { kind, name: to.name, recipient, url }),
          `gift_note_${kind}`,
        )
      },
    })
    if (report.failed > 0) {
      // Counts alone: a note is somebody's words to somebody.
      await recordOpsEvent(db, {
        kind: 'gift_note_failed',
        detail: `${report.failed} not posted this run`,
      })
    }
    if (report.sent || report.failed || report.told) logEvent('info', 'gift_notes', { ...report })
    return { result: report }
  },
})
