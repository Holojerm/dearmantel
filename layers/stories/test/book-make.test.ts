// The two printings, against what a real Chromium made of a small book.

import { describe, expect, it } from 'vitest'

import { coverHtml } from '../server/utils/book-cover'
import { readPdf } from '../server/utils/book-check'
import { planBook } from '../server/utils/book-html'
import { makeBook } from '../server/utils/book-make'
import { bookCoverSize, bookPageSize, LULU_LETTER, RPI_8X10 } from '../shared/utils/book-spec'
import { PRINTED_INSIDE, PRINTED_LINES } from './book-fixture'
import { book, chapter, fakePdf, fakeRenderer, pagesOf, picture, read, talk } from './book-kit'
import { SAMPLE_PICTURES, sampleYear, type SamplePictures } from './sample-year'

const REAL = book({
  chapters: [
    chapter({ paragraphs: talk(120) }),
    chapter({
      question: 'Who <b>taught</b> you?',
      kind: 'typed',
      seconds: null,
      paragraphs: ['I did.'],
    }),
  ],
})

async function unpack(printed: string): Promise<Uint8Array> {
  const bytes = Uint8Array.from(atob(printed), (char) => char.charCodeAt(0))
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

describe('what Chromium printed', () => {
  it('names the line every word is on', async () => {
    const { places } = readPdf(await unpack(PRINTED_LINES))
    const words = talk(120).join(' ').split(' ').length
    expect(places.get('w0')).toBe(places.get('w1'))
    // Later words are never on an earlier line of their own paragraph.
    for (let at = 1; at < 60; at += 1) {
      const step = places.get(`w${at}`)! - places.get(`w${at - 1}`)!
      expect(step === 0 || step === 1).toBe(true)
    }
    expect(places.size).toBeGreaterThan(words)
  })

  it('has as many pages as were laid out, all of the size asked for, and no links', async () => {
    const inside = readPdf(await unpack(PRINTED_INSIDE))
    const plan = planBook(REAL, RPI_8X10, readPdf(await unpack(PRINTED_LINES)).places)
    expect(inside.pages).toHaveLength(plan.pages.length)
    for (const box of inside.boxes) expect(box).toEqual({ width: 594, height: 738 })
    expect(inside.fonts.missing).toEqual([])
    expect(inside.fonts.embedded.toSorted()).toEqual([
      'InstrumentSerif-Regular',
      expect.stringMatching(/^Inter/),
      expect.stringMatching(/^Lora/),
    ])
    expect(inside.annotations).toBe(false)
    expect(inside.places.size).toBe(0)
  })

  it('becomes a book whose list of questions is right, and only too thin', async () => {
    const printed: string[] = []
    const sizes: { width: number; height: number }[] = []
    const files = await makeBook(REAL, RPI_8X10, {
      fonts: {},
      render: async (html, size) => {
        printed.push(html)
        sizes.push(size)
        if (printed.length === 1) return unpack(PRINTED_LINES)
        if (printed.length === 2) return unpack(PRINTED_INSIDE)
        return fakePdf({ pages: 1, ...size })
      },
    })
    expect(files.problems).toEqual([{ code: 'too-few-pages', level: 'stops', chapter: null }])
    expect(sizes.slice(1)).toEqual([bookPageSize(RPI_8X10), bookCoverSize(RPI_8X10, files.pages)])

    const pages = pagesOf(printed[1]!)
    const list = read(pages.find((page) => page.includes('The questions'))!)
    for (const { question } of REAL.chapters) {
      const page = pages.findIndex(
        (html) => html.includes('class="display question"') && read(html).includes(question!),
      )
      expect(page).toBeGreaterThan(0)
      expect(list).toContain(`${page + 1} ${question}`)
    }
  })
})

describe('making a book', () => {
  it('refuses to go on when the pages printed are not the pages laid out', async () => {
    const { render } = fakeRenderer()
    const short = async (html: string, size: { width: number; height: number }) =>
      html.includes('<section') ? fakePdf({ pages: 3, ...size }) : render(html, size)
    await expect(makeBook(REAL, RPI_8X10, { render: short, fonts: {} })).rejects.toThrow(
      'printed as 3',
    )
  })

  it('refuses a first printing that lost a word', async () => {
    const render = async () => fakePdf({ pages: 4, width: 6, height: 1 })
    await expect(makeBook(REAL, RPI_8X10, { render, fonts: {} })).rejects.toThrow('no place')
  })

  it.each([RPI_8X10, LULU_LETTER])('makes the sample year for $printer', async (spec) => {
    const pictures = Object.fromEntries(
      SAMPLE_PICTURES.map((name) => [name, picture(2000, 1400)]),
    ) as unknown as SamplePictures
    const year = sampleYear(pictures)
    const kinds = year.chapters.map(({ kind }) => kind)
    expect(kinds.filter((kind) => kind === 'voice')).toHaveLength(9)
    expect(kinds.filter((kind) => kind === 'page')).toHaveLength(2)
    expect(kinds.filter((kind) => kind === 'typed')).toHaveLength(1)
    const files = await makeBook(year, spec, { render: fakeRenderer().render, fonts: {} })
    expect(files.problems).toEqual([])
    expect(files.pages).toBeGreaterThanOrEqual(50)
    expect(files.pages).toBeLessThanOrEqual(80)
  })
})

describe('the cover', () => {
  it('has the title on the front, and on a spine wide enough for it', () => {
    const times = (pages: number) =>
      coverHtml(REAL, RPI_8X10, {}, pages).split('>What Odile Told Us<').length - 1
    // Once more than on the paper: the document is called by it too.
    expect(times(40)).toBe(2)
    expect(times(56)).toBe(3)
  })

  it('is one sheet of the size the page count asks for', () => {
    expect(coverHtml(REAL, RPI_8X10, {}, 56)).toContain('@page { size: 18.443in 11.750in')
  })
})
