// The gift letter on paper: what fits on one sheet, where the photo goes, that
// every word a person wrote is escaped, and that nothing in it opens the room.

import { describe, expect, it } from 'vitest'

import { giftHtml, type GiftLetterContent } from '../server/utils/gift-html'
import { giftFits, giftLines, giftPhotoInches, GIFT_WORDS_MAX } from '../shared/utils/gift-layout'

const content: GiftLetterContent = {
  greeting: 'Dear Mom,',
  words: 'These are for you.',
  signed: 'Love, Ann',
  giverName: 'Ann',
  familyName: 'Lee',
  photo: null,
  site: 'dearmantel.com',
  support: 'support@dearmantel.com',
  fonts: {},
}
const photo = { src: 'data:image/jpeg;base64,AAAA', width: 1200, height: 900 }
const pages = (html: string) => html.split('<section').slice(1)

describe('what fits', () => {
  it('counts a blank line as a line, and a long one as several', () => {
    expect(giftLines('one\n\ntwo')).toBe(3)
    expect(giftLines('x'.repeat(57))).toBe(2)
  })

  it('refuses words that are too long, and short ones with too many line breaks', () => {
    expect(giftFits('a '.repeat(GIFT_WORDS_MAX / 2).trim())).toBe(true)
    expect(giftFits('a'.repeat(GIFT_WORDS_MAX + 1))).toBe(false)
    expect(giftFits(Array.from({ length: 19 }, () => 'a').join('\n'))).toBe(false)
  })
})

describe('the photo', () => {
  it('goes under a few words, and on the back when the words fill the page', () => {
    const [front] = pages(giftHtml({ ...content, photo }))
    expect(front).toContain('<img')
    const many = 'word '.repeat(170).trim()
    expect(giftPhotoInches(many)).toBeNull()
    const [words, back] = pages(giftHtml({ ...content, words: many, photo }))
    expect(words).not.toContain('<img')
    expect(back).toContain('<img')
  })

  it('keeps its own shape', () => {
    const html = giftHtml({ ...content, photo: { ...photo, width: 900, height: 1200 } })
    const [, width, height] = html.match(/width:([\d.]+)in;height:([\d.]+)in/)!
    expect(Number(width) / Number(height)).toBeCloseTo(0.75, 2)
  })
})

describe('what it says', () => {
  it('escapes every word a person wrote', () => {
    const bad = '<img src=x onerror=1>'
    const html = giftHtml({
      ...content,
      greeting: bad,
      words: bad,
      signed: bad,
      giverName: bad,
      familyName: bad,
    })
    expect(html).not.toContain('<img')
  })

  it('has no link, no code and nothing to load', () => {
    const html = giftHtml(content)
    expect(html).not.toMatch(/https?:|href|<script|<svg[^>]*qr/i)
    expect(pages(html)).toHaveLength(2)
  })

  it('says who gave it, that nothing is owed, and how to stop it', () => {
    const [, back] = pages(giftHtml(content))
    expect(back).toContain('Ann has given you the Lee Gazette')
    expect(back).toContain('Nobody will ask you for money')
    expect(back).toContain('If you would rather not have it')
  })
})
