// Sample data for every email — what `bun run email:dev` and `bun run
// email:preview` fill the templates with, and what test/emails.test.ts renders
// to prove every template compiles, fills in and escapes. One entry per file in
// emails/templates/; the test fails when the two lists disagree.
//
// Plain data, no imports: it runs in Bun (the dev server) and in workerd (the
// test suite), which share nothing else.

export type EmailSample = Record<string, unknown>

const brand = { appName: 'My App', appUrl: 'https://my-app.example' }

export const SAMPLES: Record<string, EmailSample> = {
  'access-ended': { ...brand, name: 'Ada', canceled: true },
  'account-deleted': { ...brand, name: 'Ada' },
  'feedback-reply': {
    ...brand,
    reply: 'Fixed in this morning’s release — thanks for the report.',
    quoted: 'The export button does nothing on Safari',
  },
  invite: {
    ...brand,
    inviterName: 'Ada Lovelace',
    url: `${brand.appUrl}/invite/3q2-8wZk1fYb7Jm4Xc9RtLpNv6HsQeUa0DgKoIiTyBw`,
    expiresDays: 30,
  },
  'mantel-invite': {
    ...brand,
    inviterName: 'Ada Lovelace',
    url: `${brand.appUrl}/invite/3q2-8wZk1fYb7Jm4Xc9RtLpNv6HsQeUa0DgKoIiTyBw`,
    expiresDays: 30,
    mantelName: 'Leo',
  },
  'news-invite': {
    ...brand,
    inviterName: 'Ada Lovelace',
    url: `${brand.appUrl}/invite/3q2-8wZk1fYb7Jm4Xc9RtLpNv6HsQeUa0DgKoIiTyBw`,
    expiresDays: 30,
    mantelName: 'Leo',
  },
  'family-invite': {
    ...brand,
    inviterName: 'Ada Lovelace',
    familyName: 'The Lovelaces',
    url: `${brand.appUrl}/invite/3q2-8wZk1fYb7Jm4Xc9RtLpNv6HsQeUa0DgKoIiTyBw`,
    expiresDays: 30,
  },
  'mail-arrived': { ...brand },
  'mantel-recovery': {
    ...brand,
    mantelName: 'Leo',
    readyDate: 'December 16, 2026',
    url: `${brand.appUrl}/mantels/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11`,
  },
  'mantel-handover': {
    ...brand,
    mantelName: 'Leo',
    url: `${brand.appUrl}/mantels`,
  },
  'mantel-handover-named': {
    ...brand,
    mantelName: 'Leo',
    keeperName: 'Ada Lovelace',
    email: 'leo@example.com',
    handoverDate: 'June 14, 2044',
    url: `${brand.appUrl}/mantels/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11`,
  },
  'mantel-handover-due': {
    ...brand,
    mantelName: 'Leo',
    url: `${brand.appUrl}/mantels/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11`,
  },
  'mantel-closed': {
    ...brand,
    mantelName: 'Leo',
    url: `${brand.appUrl}/people`,
  },
  'mantel-closed-keepers': {
    ...brand,
    mantelName: 'Leo',
    url: `${brand.appUrl}/mantels/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11`,
  },
  'mantel-code-replaced': {
    ...brand,
    mantelName: 'Leo',
    url: `${brand.appUrl}/mantels/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11`,
  },
  'key-copy-replaced': {
    ...brand,
    secret: 'recovery code',
    url: `${brand.appUrl}/settings/security`,
  },
  note: {
    ...brand,
    heading: 'Exports are here',
    paragraphs: [
      'You can now export everything in your account as a single file.',
      'It is on your account page, under Your data.',
    ],
    button: { label: 'See what changed', url: `${brand.appUrl}/changelog` },
    footnote: 'You’re receiving this because you have an account at My App.',
  },
  'pass-expiring': { ...brand, name: 'Ada', date: 'October 7' },
  'gazette-renewal': {
    ...brand,
    name: 'Ada',
    familyName: 'The Lees',
    day: 'Saturday, December 18, 2027',
    amount: '$90',
    url: `${brand.appUrl}/room/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11/gazette/post`,
  },
  'gift-note': {
    ...brand,
    heading: 'The note to Mom needs you to read its pages',
    name: 'Ada',
    what: 'The gazette you gave Mom is paid for. The note to go ahead of it is written, and nobody has read its pages yet, so it has not gone.',
    next: 'Open the pages and say they are right. It goes to the printer on the next working day.',
    button: 'Read the pages',
    url: `${brand.appUrl}/room/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11/gift`,
  },
  'gazette-takeover': {
    ...brand,
    name: 'Ada',
    by: 'Robert',
    familyName: 'The Lees',
    recipient: 'Robert Lee',
    day: 'Tuesday, January 5, 2027',
    url: `${brand.appUrl}/room/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11/gazette/post`,
  },
  'gazette-takeover-ask': {
    ...brand,
    name: 'Robert',
    from: 'Ada',
    familyName: 'The Lees',
    recipient: 'Robert Lee',
    day: 'Tuesday, January 5, 2027',
    url: `${brand.appUrl}/room/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11/gazette/post`,
  },
  'gazette-takeover-off': {
    ...brand,
    heading: 'You still pay for the gazette by post',
    name: 'Ada',
    other: 'Robert',
    recipient: 'Robert Lee',
    day: 'Tuesday, January 5, 2027',
    url: `${brand.appUrl}/room/4b0f6c1e-0d3a-4c1f-9e57-1f2f6b6f0a11/gazette/post`,
    stays: true,
    renews: true,
  },
  'payment-failed': { ...brand, name: 'Ada' },
  'password-reset': {
    ...brand,
    url: `${brand.appUrl}/auth/reset#token=8a1b3c`,
    expiresMinutes: 30,
  },
  purchase: { ...brand, name: 'Ada', ends: 'January 5, 2027' },
  'subscribe-confirm': {
    ...brand,
    url: `${brand.appUrl}/updates/confirm#t=9e2f`,
    days: 7,
  },
  'verify-email': {
    ...brand,
    url: `${brand.appUrl}/auth/verify-email#token=5d7e9f`,
    expiresMinutes: 60,
  },
}
