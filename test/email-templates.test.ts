// The transactional emails: escaping, and the plain-text alternative.
//
// Names come from OAuth providers, which means they're attacker-controllable —
// "Ada <script>" is a valid GitHub display name. These render into HTML that
// gets delivered to an inbox, so escaping is the security-relevant part.

import { describe, expect, it } from 'vitest'
import { noteEmail, subscribeConfirmEmail } from '../server/utils/email-notes'
import { feedbackReplyEmail, gazetteRenewalEmail } from '../server/utils/email-templates'
import {
  gazetteTakeoverAskEmail,
  gazetteTakeoverEmail,
  gazetteTakeoverOffEmail,
} from '../server/utils/email-templates-takeover'

const BRAND = { appName: 'My App', appUrl: 'https://example.com' }

describe('noteEmail', () => {
  const note = {
    subject: 'Exports are here',
    heading: 'Exports are here',
    paragraphs: ['First paragraph.', 'Second paragraph.'],
    button: { label: 'See what changed', url: 'https://example.com/changelog' },
    footnote: 'You are receiving this because you have an account.',
  }

  it('renders every paragraph, the button and the footnote in both parts', () => {
    const email = noteEmail(BRAND, note)
    expect(email.subject).toBe('Exports are here')
    for (const part of [email.html, email.text]) {
      expect(part).toContain('First paragraph.')
      expect(part).toContain('Second paragraph.')
      expect(part).toContain('https://example.com/changelog')
      expect(part).toContain('You are receiving this because')
    }
    expect(email.text).toContain('See what changed: https://example.com/changelog')
  })

  it('leaves the button out when there is none', () => {
    const email = noteEmail(BRAND, { ...note, button: undefined })
    expect(email.text).not.toContain('changelog')
    expect(email.text).not.toMatch(/\n{3,}/)
  })

  it('escapes hostile copy', () => {
    const email = noteEmail(BRAND, { ...note, paragraphs: ['<script>alert(1)</script>'] })
    expect(email.html).not.toContain('<script>')
    expect(email.html).toContain('&lt;script&gt;')
  })
})

describe('subscribeConfirmEmail', () => {
  it('carries the link and says how long it works', () => {
    const email = subscribeConfirmEmail(BRAND, { url: 'https://example.com/c#s=1&t=2', days: 7 })
    expect(email.html).toContain('https://example.com/c#s=1&amp;t=2')
    expect(email.text).toContain('https://example.com/c#s=1&t=2')
    expect(email.text).toContain('7 days')
  })
})

describe('feedbackReplyEmail', () => {
  it('quotes back what the person originally wrote', () => {
    const email = feedbackReplyEmail(BRAND, {
      reply: 'Fixed in this morning\u2019s release \u2014 thanks for the report.',
      originalMessage: 'The export button does nothing on Safari',
    })
    expect(email.html).toContain('The export button does nothing on Safari')
    expect(email.subject).toContain('My App')
  })

  it('escapes the original message, which anyone on the internet can write', () => {
    // POST /api/feedback is public by design, so this string is genuinely
    // attacker-supplied — and it ends up in an email we send from our domain.
    const email = feedbackReplyEmail(BRAND, {
      reply: 'Thanks!',
      originalMessage: '<img src=x onerror="alert(1)">',
    })
    // Every email carries the logo as an <img>, so match the attacker's tag.
    expect(email.html).not.toContain('<img src=x')
    expect(email.html).toContain('&lt;img')
  })

  it('truncates a very long original rather than mailing the whole essay back', () => {
    const email = feedbackReplyEmail(BRAND, {
      reply: 'Noted.',
      originalMessage: 'x'.repeat(2000),
    })
    expect(email.html).toContain(`${'x'.repeat(600)}\u2026`)
    expect(email.html).not.toContain('x'.repeat(601))
  })

  it('ships a plain-text alternative', () => {
    const email = feedbackReplyEmail(BRAND, { reply: 'Thanks!', originalMessage: 'Hello' })
    expect(email.text).not.toContain('<')
    expect(email.text).toContain('Thanks!')
  })
})

describe('gazetteRenewalEmail', () => {
  const opts = {
    name: 'Ada',
    familyName: 'The Lees',
    renewsAt: new Date('2027-12-18T02:30:00Z'),
    amount: '$90',
    url: 'https://example.com/room/f1/gazette/post',
  }

  it('says the day, the amount, and that cancelling is one button on the gazette page', () => {
    const email = gazetteRenewalEmail(BRAND, opts)
    expect(email.subject).toBe('The gazette by post renews on Saturday, December 18, 2027')
    expect(email.text).toContain(
      'Ada, the yearly gazette by post you pay for in The Lees renews on Saturday, December 18, 2027.',
    )
    expect(email.text).toContain('Your card is charged $90 that day, plus tax where it applies')
    expect(email.text).toContain('cancelling is one button on the gazette page of your family room')
    expect(email.text).toContain('Open the gazette page: https://example.com/room/f1/gazette/post')
    expect(email.html).toContain('href="https://example.com/room/f1/gazette/post"')
  })

  it('leaves the family out when the payer is no longer in it', () => {
    const email = gazetteRenewalEmail(BRAND, { ...opts, familyName: null })
    expect(email.text).toContain('the yearly gazette by post you pay for renews on')
    expect(email.html).not.toContain(' in  ')
  })
})

describe('the gazette takeover emails', () => {
  const common = {
    recipient: 'Robert Lee',
    day: new Date('2027-01-05T02:30:00Z'),
    url: 'https://example.com/room/f1/gazette/post',
  }
  const DAY = 'Tuesday, January 5, 2027'

  it('asks a member to pay: who asks, from which day, and that doing nothing changes nothing', () => {
    const email = gazetteTakeoverAskEmail(BRAND, {
      ...common,
      name: 'Robert',
      from: 'Ada',
      familyName: 'The Lees',
    })
    expect(email.subject).toBe('Ada asks you to pay for a gazette by post')
    expect(email.text).toContain(
      'Robert, Ada pays for the gazette posted to Robert Lee from the room of The Lees, and asks whether you would pay for it from now on.',
    )
    expect(email.text).toContain(`you pay from ${DAY}, the day what Ada has paid for runs out`)
    expect(email.text).toContain('Nothing is charged before that day, and nobody pays twice.')
    expect(email.text).toContain('If you would rather not, do nothing. Ada keeps paying.')
    expect(email.text).toContain('Pay for this myself: https://example.com/room/f1/gazette/post')
    expect(email.html).toContain('href="https://example.com/room/f1/gazette/post"')
  })

  it('tells the payer who takes over, from which day, and how to undo it', () => {
    const email = gazetteTakeoverEmail(BRAND, {
      ...common,
      name: 'Ada',
      by: 'Robert',
      familyName: null,
    })
    expect(email.subject).toBe(`Robert pays for the gazette by post from ${DAY}`)
    expect(email.text).toContain(
      `Ada, Robert has taken over paying for the gazette posted to Robert Lee. It changes hands on ${DAY}`,
    )
    expect(email.text).toContain('Your card is not charged again, and nothing is refunded')
    // Taking over paying is no way to see the address.
    expect(email.text).toContain(
      "It is still posted to Robert Lee's own address, which only Robert Lee can see.",
    )
    expect(email.text).not.toContain('can see the address')
    expect(email.text).toContain(
      `"Keep paying for it myself" on the gazette page undoes it in one step, any day before ${DAY}.`,
    )
  })

  it('tells the payer it stays with them, and whether it renews', () => {
    const stays = { ...common, name: 'Ada', other: 'Robert', outcome: 'stays' as const }
    const renews = gazetteTakeoverOffEmail(BRAND, { ...stays, renews: true })
    expect(renews.subject).toBe('You still pay for the gazette by post')
    expect(renews.text).toContain(
      `Ada, Robert is no longer taking over paying for the gazette posted to Robert Lee. It stays with you. It renews on ${DAY} and your card is charged that day, as before.`,
    )
    const ends = gazetteTakeoverOffEmail(BRAND, { ...stays, renews: false })
    expect(ends.text).toContain(
      `It stays with you. It ends on ${DAY}, as you had chosen, and nothing more is charged.`,
    )
    expect(ends.text).not.toContain('It renews')
    expect(ends.html).not.toContain('It renews')
  })

  it('tells the person who was taking over that nothing is charged, and why', () => {
    const to = { ...common, name: 'Robert', other: 'Ada', renews: true }
    const kept = gazetteTakeoverOffEmail(BRAND, { ...to, outcome: 'kept' })
    expect(kept.subject).toBe('You are not taking over the gazette by post')
    expect(kept.text).toContain(
      'Robert, Ada keeps paying for the gazette posted to Robert Lee, so you do not take it over. Your card is not charged.',
    )
    // What the old payer's subscription does is not this person's to be told.
    expect(kept.text).not.toContain('It renews')
    const ended = gazetteTakeoverOffEmail(BRAND, { ...to, outcome: 'ended' })
    expect(ended.text).toContain(
      `Robert, the gazette posted to Robert Lee ended before ${DAY}, so there is nothing to take over. Your card is not charged.`,
    )
  })
})
