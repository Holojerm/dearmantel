// The email about a gift note: every trouble has its words, it reads as a
// sentence, and it never says that a note arrived.

import { describe, expect, it } from 'vitest'

import { GIFT_TROUBLES } from '#layers/print/shared/utils/gift-troubles'
import { giftNoteEmail } from '#server/utils/email-templates-gift'

const brand = { appName: 'Dear Mantel', appUrl: 'https://dearmantel.example' }

describe('the email about a gift note', () => {
  it.each(GIFT_TROUBLES)('%s', (kind) => {
    const email = giftNoteEmail(brand as Parameters<typeof giftNoteEmail>[0], {
      kind,
      name: 'Ann & Co',
      recipient: '<Mom>',
      url: 'https://dearmantel.example/room/1/gift',
    })
    expect(email.subject).toContain('<Mom>')
    expect(email.html).not.toContain('<Mom>')
    expect(email.text).toContain('https://dearmantel.example/room/1/gift')
    expect(email.text).not.toMatch(/\{\{|undefined|has arrived|was delivered/)
  })
})
