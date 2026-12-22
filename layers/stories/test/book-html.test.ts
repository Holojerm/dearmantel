// The pages of the book: what is on which, and that nothing in it is markup
// somebody typed.

import { describe, expect, it } from 'vitest'

import { bookBreaks, bookPictureSize, bookQuotes } from '../server/utils/book-html'
import { makeBook } from '../server/utils/book-make'
import { LULU_LETTER, RPI_8X10, type BookSpec } from '../shared/utils/book-spec'
import type { BookContent } from '../shared/utils/book-types'
import { book, chapter, fakeRenderer, pagesOf, picture, read, talk } from './book-kit'

async function printed(content: BookContent, spec: BookSpec = RPI_8X10) {
  const { render, printed } = fakeRenderer()
  const files = await makeBook(content, spec, { render, fonts: {} })
  const pages = pagesOf(printed[1]!)
  return { files, pages, words: pages.map(read), html: printed }
}

const opensAt = (pages: string[]) =>
  pages.flatMap((page, at) => (page.includes('class="display question"') ? [at + 1] : []))

const year = (over: Partial<BookContent> = {}) =>
  book({
    chapters: [
      chapter({ question: 'One?', paragraphs: talk(900) }),
      chapter({ question: 'Two?', paragraphs: talk(12), photos: [picture(2000, 1400, 'A dog')] }),
      chapter({
        question: 'Three?',
        kind: 'page',
        seconds: null,
        page: picture(1700, 2200),
        paragraphs: talk(80),
        photos: [picture(1800, 1200, 'A barn')],
      }),
      chapter({
        question: 'Four?',
        paragraphs: talk(620),
        photos: [picture(1000, 1500), picture(2400, 1600)],
      }),
      chapter({ question: 'Five?', paragraphs: talk(250) }),
    ],
    ...over,
  })

describe('where things are', () => {
  it.each([RPI_8X10, LULU_LETTER])(
    'opens every answer on the right, for $printer',
    async (spec) => {
      const opened = opensAt((await printed(year(), spec)).pages)
      expect(opened).toHaveLength(5)
      for (const page of opened) expect(page % 2).toBe(1)
    },
  )

  it('lists the questions with the page each is really on', async () => {
    const { pages, words } = await printed(year({ dedication: 'For Leo' }))
    const list = words.find((page) => page.startsWith('The questions'))!
    const opened = opensAt(pages)
    const names = ['One?', 'Two?', 'Three?', 'Four?', 'Five?']
    expect(list).toBe(`The questions ${names.map((name, at) => `${opened[at]} ${name}`).join(' ')}`)
    names.forEach((name, at) => expect(words[opened[at]! - 1]).toContain(name))
  })

  it('says every word once and in order', async () => {
    const { words } = await printed(book({ chapters: [chapter({ paragraphs: talk(1700) })] }))
    const said = words
      .filter((page) => page.includes('river') || page.includes('went down'))
      .join(' ')
      .replace(/^.*?with Leo/, '')
    const kept = (text: string) =>
      text
        .replace(/[^a-z. ]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
    expect(kept(words.join(' '))).toContain(kept(talk(1700)[3]!.slice(0, 40)))
    expect(said.match(/\briver\b/g)).toHaveLength(
      talk(1700)
        .join(' ')
        .match(/\briver\b/g)!.length,
    )
  })

  it('makes a page of every photograph it is given, and of the one opposite the title', async () => {
    const { pages, words } = await printed(year({ frontispiece: picture(2000, 1500, 'Home') }))
    expect(pages.join('').match(/<img /g)).toHaveLength(6)
    expect(words[1]).toBe('Home')
    expect(words[2]).toContain('What Odile Told Us')
  })

  it('puts a page they wrote on the left, with the same words in type opposite', async () => {
    const { pages, words } = await printed(year())
    const at = opensAt(pages)[2]!
    expect(pages[at]).toContain('<img ')
    expect(read(pages[at]!)).toBe('')
    expect(words[at + 1]).toContain('and then she went down')
  })

  it('prints a page nobody has typed out yet', async () => {
    const only = chapter({ kind: 'page', page: picture(1700, 2200), paragraphs: [] })
    const { pages } = await printed(book({ chapters: [only] }))
    expect(pages[opensAt(pages)[0]!]).toContain('<img ')
  })

  it('ends on a blank page when the printer needs one more', async () => {
    const { files, words } = await printed(year())
    expect(files.pages % 2).toBe(0)
    expect(words.at(-1) === '' ? words.at(-2) : words.at(-1)).toContain('Made with Dear Mantel')
  })
})

describe('what it says', () => {
  it('escapes everything a person wrote', async () => {
    const bad = '<img src=x onerror=alert(1)>&"'
    const { html, words } = await printed(
      book({
        name: bad,
        familyName: bad,
        title: bad,
        dedication: bad,
        site: bad,
        frontispiece: picture(900, 900, bad),
        chapters: [chapter({ question: bad, askedBy: bad, with: bad, paragraphs: [bad] })],
      }),
    )
    expect(html).toHaveLength(3)
    for (const document of html) expect(document).not.toContain('<img src=x')
    expect(words.join(' ')).toContain('<img src=x onerror=alert(1)>&')
  })

  it('has no script, no link and nothing to fetch', async () => {
    const { html } = await printed(year({ dedication: 'See https://example.com/a?b=c' }))
    expect(html[1]).not.toMatch(/<a[\s>]|<script|<link|@import/)
    for (const document of html) expect(document).not.toMatch(/(?:src|href)="(?:https?:)?\/\//)
    expect(html[2]).not.toMatch(/<a[\s>]|<script|<link|@import/)
  })

  it('keeps what nobody could make out in place, and says where at the end', async () => {
    const lost = 'Her name was (cannot make this out), I think.'
    const { pages, words } = await printed(
      book({ chapters: [chapter({ paragraphs: [lost] }), chapter({ paragraphs: [lost] })] }),
    )
    const [first, second] = opensAt(pages)
    expect(words[first! - 1]).toContain(lost)
    expect(words.join(' ')).toContain(
      `Where it says (cannot make this out), on pages ${first} and ${second}, nobody could.`,
    )
  })

  it('names who asked, and says when, how long and with whom', async () => {
    const { pages, words } = await printed(book({ chapters: [chapter({ askedBy: 'Leo' })] }))
    const opening = words[opensAt(pages)[0]! - 1]!
    expect(opening).toContain('Asked by Leo')
    expect(opening).toContain('8 March 2026')
    expect(opening).toContain('4 minutes, out loud')
    expect(opening).toContain('with Leo')
  })

  it('says of how it was made only what is so', async () => {
    const typed = chapter({ kind: 'typed', seconds: null })
    const page = chapter({ kind: 'page', page: picture(1700, 2200), paragraphs: [] })
    const made = async (...chapters: ReturnType<typeof chapter>[]) =>
      (await printed(book({ chapters }))).words.find((text) => text.startsWith('How this book'))!
    expect(await made(chapter(), chapter())).toContain('The answers were spoken')
    expect(await made(chapter(), chapter(), typed)).toContain('Most of the answers were spoken')
    expect(await made(chapter(), typed, typed)).toContain('One of the answers was spoken')
    expect(await made(typed)).not.toContain('spoken')
    expect(await made(page)).not.toContain('in type beside it')
  })

  it('prints something nobody asked', async () => {
    const { pages } = await printed(book({ chapters: [chapter({ question: null })] }))
    expect(opensAt(pages)).toHaveLength(1)
  })

  it('curls their quotation marks and changes nothing else', () => {
    expect(bookQuotes(`It's "all right", in '84. The '60s. Don't.`)).toBe(
      'It’s “all right”, in ’84. The ’60s. Don’t.',
    )
  })

  it('breaks a word that is wider than the page', async () => {
    const { words } = await printed(
      book({ chapters: [chapter({ paragraphs: ['a'.repeat(400)] })] }),
    )
    expect(words.join('').replace(/\s/g, '')).toContain('a'.repeat(400))
  })
})

describe('how lines are shared between pages', () => {
  const paragraphs = (...lengths: number[]) =>
    lengths.flatMap((length) =>
      Array.from({ length }, (_, at) => ({ opens: at === 0, closes: at === length - 1 })),
    )
  const alone = (lines: ReturnType<typeof paragraphs>, counts: number[]) => {
    let at = 0
    return counts.slice(0, -1).some((count) => {
      at += count
      const above = lines[at - 1]!
      const below = lines[at]!
      return (above.opens && !above.closes) || (below.closes && !below.opens)
    })
  }

  it('leaves no first or last line of a paragraph alone, and no two-line last page', () => {
    for (let seed = 1; seed < 400; seed += 1) {
      const lines = paragraphs(
        ...Array.from({ length: 16 }, (_, at) => 2 + ((seed * (at + 3) * 7919) % 9)),
      )
      const counts = bookBreaks(lines, 18, 30)
      expect(counts.reduce((sum, count) => sum + count, 0)).toBe(lines.length)
      expect(counts[0]).toBeLessThanOrEqual(18)
      for (const count of counts.slice(1)) expect(count).toBeLessThanOrEqual(30)
      expect(alone(lines, counts)).toBe(false)
      if (counts.length > 1) expect(counts.at(-1)).toBeGreaterThanOrEqual(5)
    }
  })

  it('needs one page for a short answer', () => {
    expect(bookBreaks(paragraphs(2), 18, 30)).toEqual([2])
  })
})

describe('how large a photograph is printed', () => {
  const ppi = (pixels: number, points: number) => pixels / (points / 72)

  it('keeps its own shape and stays inside the page', () => {
    const size = bookPictureSize(picture(4000, 1500), 478, 570)
    expect(size.width).toBeCloseTo(478)
    expect(size.width / size.height).toBeCloseTo(4000 / 1500)
  })

  it('is printed smaller sooner than soft', () => {
    const size = bookPictureSize(picture(900, 700), 478, 570)
    expect(ppi(900, size.width)).toBeCloseTo(220)
  })

  it('is never a stamp, whatever it holds', () => {
    expect(bookPictureSize(picture(300, 200), 478, 570).width).toBeCloseTo(216)
  })
})
