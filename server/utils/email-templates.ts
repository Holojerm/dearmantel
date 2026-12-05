// The transactional emails this app sends, as plain functions returning
// { subject, html, text }. The wording is in emails/templates/<name>.vue and
// its .txt sibling — Maizzle compiles those at build time into
// server/emails/generated.ts, and renderEmail() fills in the data. What stays
// here is what a template cannot do: the subject lines, and turning a Date or an
// enum into the strings a template reads. See .claude/docs/email.md.
//
// Every email ships a real plain-text alternative. Spam filters read it, and so
// do the people who turned HTML off.
//
// Names come from OAuth providers, which means they're attacker-controllable —
// "Ada <script>" is a valid GitHub display name. They reach the template as
// data, and renderEmail() escapes data.

import { renderEmail, type EmailName } from './render-email'

export interface EmailContent {
  subject: string
  html: string
  text: string
}

export interface Branding {
  appName: string
  appUrl: string
}

/**
 * Subject in TypeScript, body from the compiled template of the same name.
 * Exported for the other template files (auth, account, lifecycle) so each does
 * not spell out the same brand-merging again.
 */
export function composeEmail(
  name: EmailName,
  subject: string,
  brand: Branding,
  data: Record<string, unknown> = {},
): EmailContent {
  return {
    subject,
    ...renderEmail(name, { appName: brand.appName, appUrl: brand.appUrl, ...data }),
  }
}

const longDate = (date: Date) =>
  date.toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' })

/**
 * The gazette by post has been paid for. Stripe sends the receipt; this says
 * what happens next. Billing calls it (layers/billing › billing-notifications.ts)
 * only when `billing.notify` is on.
 */
export function purchaseEmail(
  brand: Branding,
  opts: { name: string; kind: 'subscription' | 'pass'; endsAt: Date | null },
): EmailContent {
  return composeEmail('purchase', 'The gazette by post is paid for', brand, {
    name: opts.name,
    ends: opts.endsAt ? longDate(opts.endsAt) : null,
  })
}

/** A renewal payment for the gazette by post failed. */
export function paymentFailedEmail(brand: Branding, opts: { name: string }): EmailContent {
  return composeEmail(
    'payment-failed',
    'A payment for the gazette by post did not go through',
    brand,
    {
      name: opts.name,
    },
  )
}

/**
 * A yearly gazette by post renews soon. Sent once for each renewal by the
 * daily `gazette-renewal` task (layers/room): the day, the amount, and that
 * cancelling is one button. The day is the UTC one, as every email here.
 */
export function gazetteRenewalEmail(
  brand: Branding,
  opts: {
    name: string
    familyName: string | null
    renewsAt: Date
    /** As a person reads it: "$90". Before tax. */
    amount: string
    /** The gazette page of the family room. */
    url: string
  },
): EmailContent {
  const day = opts.renewsAt.toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return composeEmail('gazette-renewal', `The gazette by post renews on ${day}`, brand, {
    name: opts.name,
    familyName: opts.familyName,
    day,
    amount: opts.amount,
    url: opts.url,
  })
}

/** The gazette by post ended: cancelled, refunded, or charged back. Never argumentative. */
export function accessEndedEmail(
  brand: Branding,
  opts: { name: string; reason: 'canceled' | 'refunded' | 'chargeback' | 'comp_revoked' },
): EmailContent {
  return composeEmail('access-ended', 'The gazette by post has ended', brand, {
    name: opts.name,
    canceled: opts.reason === 'canceled',
    refunded: opts.reason === 'refunded',
    chargeback: opts.reason === 'chargeback',
    compRevoked: opts.reason === 'comp_revoked',
  })
}

/**
 * A human reply to something someone sent through the feedback widget.
 *
 * The only email here that isn't triggered by a state change — it exists
 * because feedback with no return path is extraction rather than a loop. Sent
 * from POST /api/feedback/[id]/reply, which is admin-gated; the triage routine
 * is explicitly forbidden from calling it.
 *
 * `originalMessage` is untrusted text written by anyone on the internet. It is
 * safe here only because the template renders it as a {{double}} tag, which
 * renderEmail() escapes — a {{{triple}}} there would build an HTML-injection
 * vector into your own outbound mail.
 */
export function feedbackReplyEmail(
  brand: Branding,
  opts: { reply: string; originalMessage: string },
): EmailContent {
  // Quoted back because the reply may land weeks later, and nobody remembers
  // what they typed into a widget.
  const quoted =
    opts.originalMessage.length > 600
      ? `${opts.originalMessage.slice(0, 600)}…`
      : opts.originalMessage

  return composeEmail('feedback-reply', `Re: your feedback on ${brand.appName}`, brand, {
    reply: opts.reply,
    quoted,
  })
}

/**
 * Sent by POST /api/account/delete BEFORE the `users` row is anonymized: the
 * last message that can reach the real address. No button on purpose: the
 * account it is about no longer exists, and a "Go to your account" link under a
 * deletion notice would be a broken promise.
 */
export function accountDeletedEmail(brand: Branding, opts: { name: string }): EmailContent {
  return composeEmail('account-deleted', 'Your account has been deleted', brand, {
    name: opts.name,
  })
}

/**
 * The sign-in email's class in the taxonomy of shared/utils/notifications.ts.
 * The `security.` prefix makes isMandatoryNotification() true, so every
 * enforcement point already refuses to make it unsubscribable, even if a later
 * refactor starts passing `unsubscribe` to sendEmail(). It is sent before we
 * know whether the address has an account, so there is no user to key a
 * preference or unsubscribe URL on either.
 */
export const MAGIC_LINK_EVENT_TYPE = 'security.sign_in_link'

export interface MagicLinkEmailOptions {
  /** Absolute URL of the confirmation page, token included. */
  url: string
  /** Minutes until the link stops working — said out loud, so it isn't a surprise. */
  expiresMinutes: number
}

/**
 * The sign-in link. The copy states the expiry (so a stale link is retried, not
 * reported), gives the URL as text as well as a button (gateways rewrite
 * anchors), and tells a non-requester that ignoring it is enough.
 */
export function magicLinkEmail(brand: Branding, opts: MagicLinkEmailOptions): EmailContent {
  return composeEmail('magic-link', `Sign in to ${brand.appName}`, brand, {
    url: opts.url,
    expiresMinutes: opts.expiresMinutes,
  })
}

/** Pull app name + absolute URL out of runtime config for the templates above. */
export function emailBranding(): Branding {
  const config = useRuntimeConfig()
  return {
    appName: config.public.appName,
    // Trailing slashes turn every link into `//account`. Strip once, here.
    appUrl: (config.public.appUrl || '').replace(/\/+$/, ''),
  }
}
