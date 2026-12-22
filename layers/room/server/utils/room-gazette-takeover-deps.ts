// What a takeover asks of Stripe and of the mail, wired to the real things
// (room-gazette-takeover.ts › GazetteTakeoverDeps). Routes, the paid-checkout
// handler and the billing-outcome handler all build it here.

import { eq } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { cancelSubscription, setSubscriptionRenewal } from '#layers/billing/server/utils/stripe-api'
import { sendEmail } from '#server/utils/email'
import { emailBranding, type EmailContent } from '#server/utils/email-templates'
import {
  gazetteTakeoverEmail,
  gazetteTakeoverOffEmail,
} from '#server/utils/email-templates-takeover'
import { logEvent } from '#server/utils/log'

import { roomFamily, type RoomDb } from './room-families'
import type { GazetteTakeoverDeps, GazetteTakeoverNotice } from './room-gazette-takeover'
import { gazettePeople } from './room-post-people'

const { users } = tables

/** What a person is called where their own name cannot be read any more. */
export const GAZETTE_SOMEONE = 'Someone in your family'

/**
 * What everyone a gazette of this family may go to is called, by id: the names
 * members chose, and the names typed for those who only get post.
 */
export async function gazetteNames(db: RoomDb, familyId: string, viewerId: string | null = null) {
  return new Map(
    (await gazettePeople(db, familyId, viewerId)).map((person) => [person.id, person.name]),
  )
}

/** Send one of the takeover emails to an account. Never throws. */
export async function mailGazetteMember(
  db: RoomDb,
  userId: string,
  build: (to: { name: string }) => EmailContent,
  kind: string,
): Promise<boolean> {
  try {
    const [user] = await db
      .select({ email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    // Gone since: an account that was deleted is told nothing.
    if (!user) return false
    return (await sendEmail({ to: user.email, ...build(user) })).sent
  } catch (error) {
    logEvent('error', 'gazette_takeover_email_failed', { kind, error: String(error) })
    return false
  }
}

async function tell(db: RoomDb, notice: GazetteTakeoverNotice): Promise<void> {
  const brand = emailBranding()
  const names = await gazetteNames(db, notice.familyId)
  const other = names.get(notice.other) ?? GAZETTE_SOMEONE
  const family = await roomFamily(db, notice.to, notice.familyId)
  const common = {
    recipient: (notice.forUser && names.get(notice.forUser)) || 'a household',
    day: notice.startsAt,
    url: `${brand.appUrl}/room/${notice.familyId}/gazette/post`,
  }
  await mailGazetteMember(
    db,
    notice.to,
    (to) => {
      const name = names.get(notice.to) ?? to.name
      if (notice.kind === 'scheduled') {
        return gazetteTakeoverEmail(brand, {
          ...common,
          name,
          by: other,
          familyName: family?.name ?? null,
        })
      }
      return gazetteTakeoverOffEmail(brand, {
        ...common,
        name,
        other,
        outcome: notice.toOldPayer ? 'stays' : notice.kind === 'ended' ? 'ended' : 'kept',
        renews: notice.renews,
      })
    },
    notice.kind,
  )
}

export function gazetteTakeoverDeps(
  db: RoomDb,
  stripe: { secretKey: string; apiBase?: string },
): GazetteTakeoverDeps {
  return {
    setRenewal: (subscriptionId, renew) =>
      setSubscriptionRenewal({ ...stripe, subscriptionId, renew }),
    cancel: (subscriptionId) => cancelSubscription({ ...stripe, subscriptionId }),
    tell: (notice) => tell(db, notice),
  }
}
