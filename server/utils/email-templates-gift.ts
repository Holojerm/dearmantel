// The email to someone who gave the gazette by post, about the note they wrote
// to go ahead of it (layers/print › gift-handoff.ts): one kind for each thing
// that can keep it from being posted, and one for a note that came back.
//
// It says what happened and the one thing to do, names the person it was for by
// the name the family sees, and never quotes the note. `trouble` is one of
// layers/print › gift-troubles.ts; the type here is what keeps the two in step.

import { composeEmail, type Branding, type EmailContent } from './email-templates'

interface Words {
  heading: string
  what: string
  next: string
  button: string
}

const GAZETTE_GOES_ON = 'The gazette itself is not affected.'

const WORDS = {
  unread: (to) => ({
    heading: `The note to ${to} is waiting for you to read its pages`,
    what: `the gazette you gave ${to} is paid for. The note to go ahead of it has not gone, because its pages have not been read and approved.`,
    next: 'Open the pages and say they are right. The page tells you which day it then goes.',
    button: 'Read the pages',
  }),
  address: (to) => ({
    heading: `The note to ${to} needs an address`,
    what: `the note to go ahead of ${to}'s gazette was due to be posted, and either their address or yours is not on file.`,
    next: 'Add it, and the note goes on the next working day. The gazette needs both too.',
    button: 'Add the address',
  }),
  photo: (to) => ({
    heading: `The photo on the note to ${to} is gone`,
    what: `the photo you chose for the note to ${to} is no longer in the family room, so its pages were deleted and it has not gone.`,
    next: 'Choose another, or none, and read the pages again.',
    button: 'Open the note',
  }),
  left: (to) => ({
    heading: `The note to ${to} was not posted`,
    what: `the note to go ahead of ${to}'s gazette was not posted, because one of you is no longer in that family, or the family is closed.`,
    next: 'If you still pay for a gazette there, you can stop it renewing from your account page.',
    button: 'Open your account',
  }),
  unpaid: (to) => ({
    heading: `The note to ${to} was not posted`,
    what: `the gazette you gave ${to} was refunded or ended early, so the note to go ahead of it was not posted.`,
    next: 'Nothing more happens. If that is not what you meant, you can give it again.',
    button: 'Open the page',
  }),
  taken: (to) => ({
    heading: `The note to ${to} was not posted`,
    what: `a note has been posted to that address in the last month, or you have sent several, so this one to ${to} was not posted. We post one note to an address in a month.`,
    next: `${GAZETTE_GOES_ON} You can print the note at home and hand it over.`,
    button: 'Open the note',
  }),
  refused: (to) => ({
    heading: `The note to ${to} was not posted`,
    what: `we cannot post to the address on file for ${to}, so the note was not posted.`,
    next: 'A gazette cannot be posted there either. Reply to this email and we will refund it.',
    button: 'Open the page',
  }),
  printer: (to) => ({
    heading: `The note to ${to} was not posted`,
    what: `the printer did not take the note to ${to}. We tried for most of a day.`,
    next: `${GAZETTE_GOES_ON} Open the note and approve it again to try once more, or print it at home.`,
    button: 'Open the note',
  }),
  returned: (to) => ({
    heading: `The note to ${to} came back`,
    what: `the post office could not deliver the note to ${to}. The paper comes back to your own address.`,
    next: 'Check their address. A gazette would come back from it too.',
    button: 'Check the address',
  }),
} satisfies Record<string, (to: string) => Words>

export type GiftEmailKind = keyof typeof WORDS

export function giftNoteEmail(
  brand: Branding,
  opts: {
    kind: GiftEmailKind
    /** The giver. */
    name: string
    /** The person the note is to, by the name the family sees. */
    recipient: string
    url: string
  },
): EmailContent {
  const words = WORDS[opts.kind](opts.recipient)
  return composeEmail('gift-note', words.heading, brand, {
    ...words,
    name: opts.name,
    url: opts.url,
  })
}
