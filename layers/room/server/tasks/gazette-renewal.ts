// Daily: tell the person who pays for a yearly gazette by post that it renews
// soon, once for each renewal (../utils/room-gazette-renewal.ts).
//
// Wired like every scheduled task: `SCHEDULED_TASKS` in nuxt.config.ts, on a
// cron already in `[triggers] crons` in wrangler.toml.
//
// Hand-run in dev: curl https://dearmantel.localhost/_nitro/tasks/gazette-renewal

import { db } from '@nuxthub/db'

import { sendEmail } from '#server/utils/email'
import { emailBranding, gazetteRenewalEmail } from '#server/utils/email-templates'
import { logEvent } from '#server/utils/log'
import { recordOpsEvent } from '#server/utils/ops'

import { gazettePrice } from '../../shared/utils/room-gazette-post'
import { roomFamily } from '../utils/room-families'
import { gazettePriceDetails } from '../utils/room-gazette-plans'
import { remindGazetteRenewals, type GazetteRenewalReport } from '../utils/room-gazette-renewal'

export default defineTask<'skipped' | GazetteRenewalReport>({
  meta: {
    name: 'gazette-renewal',
    description: 'Tell each payer of a yearly gazette by post that it renews soon, once',
  },
  async run() {
    const config = useRuntimeConfig()
    const secretKey = config.stripe.secretKey
    // Nothing is for sale, or nothing can be mailed: say so rather than fail
    // every household every night.
    if (!secretKey || !config.resend.apiKey || !config.resend.from) {
      logEvent('info', 'gazette_renewal_skipped', { reason: 'unconfigured' })
      return { result: 'skipped' }
    }
    const brand = emailBranding()
    const now = Date.now()
    const report = await remindGazetteRenewals(db, {
      now,
      price: (priceId) =>
        gazettePriceDetails(priceId, { secretKey, apiBase: config.stripe.apiBase, now }),
      familyName: async (userId, familyId) =>
        (await roomFamily(db, userId, familyId))?.name ?? null,
      send: async (notice) => {
        const result = await sendEmail({
          to: notice.to,
          ...gazetteRenewalEmail(brand, {
            name: notice.name,
            familyName: notice.familyName,
            renewsAt: notice.renewsAt,
            amount: gazettePrice(notice),
            url: `${brand.appUrl}/room/${notice.familyId}/gazette/post`,
          }),
        })
        return result.sent
      },
    })
    if (report.failed > 0) {
      await recordOpsEvent(db, {
        kind: 'gazette_renewal_failed',
        detail: `${report.failed} not sent; tried again tomorrow`,
      })
    }
    logEvent('info', 'gazette_renewal', { ...report })
    return { result: report }
  },
})
