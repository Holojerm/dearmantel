// The three emails about someone else taking over paying for a household's
// gazette by post (layers/room › room-gazette-takeover.ts). Wording is in
// emails/templates/gazette-takeover*.vue; here are the subjects and the day.
//
// Every name is one a person chose and reaches the template as data, which
// renderEmail() escapes. The day is the UTC one, as every email here.

import { composeEmail, type Branding, type EmailContent } from './email-templates'

const dayOf = (date: Date) =>
  date.toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })

interface Common {
  /** Who is written to. */
  name: string
  /** The family member the gazette is posted to, by the name they chose there. */
  recipient: string
  /** The day paying changes hands, or would have. */
  day: Date
  /** The gazette page of the family room. */
  url: string
}

/** The person who pays asks another member of the family to pay instead. */
export function gazetteTakeoverAskEmail(
  brand: Branding,
  opts: Common & { from: string; familyName: string | null },
): EmailContent {
  return composeEmail(
    'gazette-takeover-ask',
    `${opts.from} asks you to pay for a gazette by post`,
    brand,
    { ...opts, day: dayOf(opts.day) },
  )
}

/** To the person who pays: someone else has taken over, from this day. */
export function gazetteTakeoverEmail(
  brand: Branding,
  opts: Common & { by: string; familyName: string | null },
): EmailContent {
  const day = dayOf(opts.day)
  return composeEmail(
    'gazette-takeover',
    `${opts.by} pays for the gazette by post from ${day}`,
    brand,
    { ...opts, day },
  )
}

/**
 * A takeover was called off before its day, to whichever of the two did not
 * call it off.
 *
 * - `stays`: to the person who was paying. It stays with them, and `renews`
 *   says whether their subscription renews on the day or ends as they chose.
 * - `kept`: to the person who was taking over. The other keeps paying.
 * - `ended`: to the person who was taking over. The household ended first.
 */
export function gazetteTakeoverOffEmail(
  brand: Branding,
  opts: Common & { other: string; outcome: 'stays' | 'kept' | 'ended'; renews: boolean },
): EmailContent {
  const heading =
    opts.outcome === 'stays'
      ? 'You still pay for the gazette by post'
      : 'You are not taking over the gazette by post'
  const stays = opts.outcome === 'stays'
  return composeEmail('gazette-takeover-off', heading, brand, {
    heading,
    name: opts.name,
    other: opts.other,
    recipient: opts.recipient,
    day: dayOf(opts.day),
    url: opts.url,
    stays,
    kept: opts.outcome === 'kept',
    ended: opts.outcome === 'ended',
    renews: stays && opts.renews,
    ends: stays && !opts.renews,
  })
}
