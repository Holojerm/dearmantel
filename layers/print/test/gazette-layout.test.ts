// Where a gazette's photos and words fall on paper, and the document that is
// made from that plan.

import { describe, expect, it } from 'vitest'

import { gazetteHtml } from '../server/utils/gazette-html'
import { pdfPageCount } from '../server/utils/pdf-renderer'
import { layoutGazette, wrappedLines, type LayoutPhoto } from '../shared/utils/gazette-layout'

const photo = (id: string, caption: string | null = 'A short line.'): LayoutPhoto => ({
  id,
  width: 1600,
  height: 1200,
  caption,
})
const photos = (count: number) => Array.from({ length: count }, (_, index) => photo(`p${index}`))
const plan = (count: number, maxPages = 4, people: string[] = []) =>
  layoutGazette({ photos: photos(count), leadId: null, people, maxPages })
const printed = (pages: ReturnType<typeof plan>['pages']) =>
  pages.flatMap((page) => page.columns?.flat() ?? [])

describe('laying out a gazette', () => {
  it('always comes to an even number of pages, within the most allowed', () => {
    for (const maxPages of [4, 6, 8]) {
      for (let count = 0; count <= 40; count += 1) {
        const made = plan(
          count,
          maxPages,
          count % 3 ? ['Denver, United States from 2 November'] : [],
        )
        expect(made.pages.length % 2, `${count} photos, ${maxPages} pages`).toBe(0)
        expect(made.pages.length).toBeLessThanOrEqual(maxPages)
      }
    }
  })

  it('prints each chosen photo once, in order, and says which did not fit', () => {
    const made = plan(30)
    const all = photos(30).map((entry) => entry.id)
    expect(made.leadId).toBe('p0')
    expect(made.placed).toEqual(['p0', ...printed(made.pages)])
    expect([...made.placed, ...made.leftOut]).toEqual(all)
    expect(made.leftOut.length).toBeGreaterThan(0)
    expect(made.pages.at(-2)?.more ?? made.pages.at(-1)?.more).toBe(made.leftOut.length)
  })

  it('leads with the chosen photo and keeps it out of the columns', () => {
    const made = layoutGazette({ photos: photos(5), leadId: 'p3', people: [], maxPages: 4 })
    expect(made.leadId).toBe('p3')
    expect(printed(made.pages)).toEqual(['p0', 'p1', 'p2', 'p4'])
  })

  it('is two pages for a month with a photo or two, and for places alone', () => {
    expect(plan(1).pages).toEqual([{ cover: true }, { places: false, closing: true }])
    expect(plan(0, 4, ['Lisbon, Portugal from 3 November']).pages).toEqual([
      { cover: true },
      { places: true, closing: true },
    ])
  })

  it('spreads the photos over one more page before it leaves a page nearly empty', () => {
    const made = plan(12, 6, ['Denver, United States from 2 November'])
    expect(made.leftOut).toEqual([])
    expect(made.pages).toHaveLength(6)
    expect(made.pages.at(-1)).toEqual({ places: true, closing: true })
    for (const page of made.pages.slice(1, -1)) {
      const [left, right] = page.columns!
      expect(left.length - right.length).toBeLessThanOrEqual(1)
      expect(left.length).toBeGreaterThan(0)
    }
  })

  it('counts the photos nobody chose with the ones that did not fit', () => {
    const made = layoutGazette({
      photos: photos(3),
      leadId: null,
      people: [],
      maxPages: 4,
      unchosen: 5,
    })
    expect(made.pages.find((page) => page.more)?.more).toBe(5)
  })

  it('gives a long caption the lines it needs', () => {
    expect(wrappedLines('', 38)).toBe(1)
    expect(wrappedLines('one two three', 38)).toBe(1)
    expect(wrappedLines('one for three', 7)).toBe(2)
    // Wide letters take more of the line than narrow ones.
    expect(wrappedLines('one two three', 7)).toBe(3)
    expect(wrappedLines('a\nb', 38)).toBe(2)
    expect(wrappedLines('x'.repeat(100), 38)).toBe(3)
    const long = photo('long', 'word '.repeat(120))
    const short = layoutGazette({ photos: photos(9), leadId: null, people: [], maxPages: 4 })
    const crowded = layoutGazette({
      photos: [...photos(4), long, ...photos(9).slice(4)],
      leadId: null,
      people: [],
      maxPages: 4,
    })
    expect(crowded.placed.length).toBeLessThan(short.placed.length + 1)
  })
})

describe('words for the household a copy goes to', () => {
  it('keeps the pages even with a few words on the back, and puts them before the places', () => {
    const afterword = 'We miss you both. '.repeat(30)
    for (const maxPages of [4, 6, 8]) {
      for (let count = 0; count <= 30; count += 3) {
        const made = layoutGazette({
          photos: photos(count),
          leadId: null,
          people: ['Denver, United States from 2 November'],
          maxPages,
          afterword,
          greeting: 'Dear Mom and Dad, here is our December.',
        })
        expect(made.pages.length % 2, `${count} photos, ${maxPages} pages`).toBe(0)
        expect(made.pages.length).toBeLessThanOrEqual(maxPages)
        expect(made.pages.filter((page) => page.afterword)).toHaveLength(1)
        const at = made.pages.findIndex((page) => page.afterword)
        expect(made.pages.findIndex((page) => page.places)).toBeGreaterThanOrEqual(at)
      }
    }
  })

  it('is laid out as before when nothing was written', () => {
    const before = layoutGazette({ photos: photos(9), leadId: null, people: [], maxPages: 4 })
    const blank = layoutGazette({
      photos: photos(9),
      leadId: null,
      people: [],
      maxPages: 4,
      greeting: '  ',
      afterword: '',
    })
    expect(blank).toEqual(before)
    expect(before.pages.some((page) => page.afterword)).toBe(false)
  })

  it('gives the front page to the greeting when it leaves the lead too little room', () => {
    const long = photo('p0', 'word '.repeat(99))
    const asked = { photos: [long, ...photos(4).slice(1)], leadId: null, people: [], maxPages: 4 }
    expect(layoutGazette(asked).leadId).toBe('p0')
    const crowded = layoutGazette({ ...asked, greeting: 'We had a lovely month. '.repeat(10) })
    expect(crowded.leadId).toBeNull()
    expect(crowded.placed).toEqual(['p0', 'p1', 'p2', 'p3'])
    const short = layoutGazette({ ...asked, greeting: 'Dear Gran,' })
    expect(short.leadId).toBe('p0')
    expect(short.leadMaxHeight).toBeLessThan(layoutGazette(asked).leadMaxHeight)
  })

  // A greeting of three printed lines and a caption of five, as in a proof
  // that left the lower half of the front page blank.
  const greeting =
    'Dear Okafors, here is November from all of us in Leeds. We missed you at the bonfire and saved you a sparkler. Chidi has a new club, the bread is getting better, and Grandpa found the old garden photos. Come and see us soon, please!'
  const caption =
    'The first proper frost of the year, and the whole family out on the back step before school with mugs of cocoa going cold in our hands. Chidi insisted on wearing his new boots, two sizes too big, and fell into the leaf pile twice. Grandpa said this was the coldest November morning he could remember since the year the pond froze over, which nobody believes, but we let him have it. Amara took this one on the old camera.'

  it('keeps the lead on the front page beside a long greeting when it fits', () => {
    const lead = photo('p0', caption)
    const made = layoutGazette({
      photos: [lead, ...photos(8).slice(1)],
      leadId: null,
      people: [],
      maxPages: 4,
      greeting,
    })
    expect(made.leadId).toBe('p0')
    expect(made.leadMaxHeight).toBeGreaterThanOrEqual(1.4)
    expect(made.leftOut).toEqual([])
  })

  it('moves the lead inside only when the words leave it no room at all', () => {
    const made = layoutGazette({
      photos: [photo('p0', caption), ...photos(4).slice(1)],
      leadId: null,
      people: [],
      maxPages: 4,
      greeting: `${greeting}\n${greeting}`,
    })
    expect(made.leadId).toBeNull()
    expect(made.placed).toEqual(['p0', 'p1', 'p2', 'p3'])
  })

  it('sizes the lead as it always has when nothing was written', () => {
    expect(layoutGazette({ photos: photos(9), leadId: null, people: [], maxPages: 4 })).toEqual(
      expect.objectContaining({ leadId: 'p0', leadMaxHeight: expect.closeTo(3.615, 3) }),
    )
    const long = layoutGazette({
      photos: [photo('p0', caption), ...photos(8).slice(1)],
      leadId: null,
      people: [],
      maxPages: 4,
    })
    expect(long.leadMaxHeight).toBeCloseTo(2.508, 3)
  })
})

describe('the printed document', () => {
  const content = {
    familyName: 'The <b>Lee</b> family',
    issueId: '2026-11',
    total: 2,
    photos: new Map([
      [
        'p0',
        {
          id: 'p0',
          src: 'data:image/jpeg;base64,AAAA',
          width: 1600,
          height: 1200,
          caption: '<script>alert(1)</script> & "quotes"',
          byline: 'Ann, 2 November',
        },
      ],
    ]),
    people: [{ name: "Ann <O'Hara>", stops: 'Lisbon, Portugal from 3 November' }],
    site: 'dearmantel.com',
    fonts: {},
  }

  it('escapes everything a person typed', () => {
    const made = layoutGazette({
      photos: [photo('p0')],
      leadId: null,
      people: ['Lisbon, Portugal from 3 November'],
      maxPages: 4,
    })
    const html = gazetteHtml(content, made)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<b>Lee</b>')
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;')
    expect(html).toContain('Ann &lt;O&#39;Hara&gt;')
    expect(html).toContain('NOV 26')
    expect(html.match(/<section class="page">/g)).toHaveLength(made.pages.length)
  })

  it('ends the back page with one line for whoever picks the copy up', () => {
    const made = layoutGazette({
      photos: [photo('p0')],
      leadId: null,
      people: [],
      maxPages: 4,
    })
    const html = gazetteHtml({ ...content, site: 'norandeltracker.com' }, made)
    expect(html.match(/class="colophon"/g)).toHaveLength(1)
    expect(html).toContain(
      'Want one for your family? <span class="address">norandeltracker.com/gazette</span>',
    )
    expect(html).not.toContain('dearmantel.com/gazette')
    expect(html).not.toMatch(/utm_|\?from=/)
  })

  it('prints the words for the household, escaped, and signs the back page', () => {
    const made = layoutGazette({
      photos: [photo('p0')],
      leadId: null,
      people: ['Lisbon, Portugal from 3 November'],
      maxPages: 4,
      greeting: 'Dear <Mom>,',
      afterword: 'See you at Christmas & bring the dog.',
    })
    const html = gazetteHtml(
      {
        ...content,
        greeting: 'Dear <Mom>,',
        afterword: 'See you at Christmas & bring the dog.',
        from: 'Ann <Lee>',
      },
      made,
    )
    expect(html).toContain('<p class="greeting display">Dear &lt;Mom&gt;,</p>')
    expect(html).toContain('<h2 class="gap">From Ann &lt;Lee&gt;</h2>')
    expect(html).toContain('See you at Christmas &amp; bring the dog.')
    expect(html.indexOf('class="afterword')).toBeLessThan(html.indexOf('class="places'))
    expect(html.match(/<section class="page">/g)).toHaveLength(made.pages.length)
  })

  it('prints no space for words nobody wrote', () => {
    const made = layoutGazette({ photos: [photo('p0')], leadId: null, people: [], maxPages: 4 })
    const html = gazetteHtml({ ...content, greeting: '', afterword: '' }, made)
    expect(html).not.toContain('class="greeting')
    expect(html).not.toContain('class="afterword')
  })

  it('counts the pages of a PDF, not the tree they hang from', () => {
    const pdf = new TextEncoder().encode(
      '%PDF-1.4\n1 0 obj<</Type /Pages /Count 2>>\n2 0 obj<</Type /Page /Parent 1 0 R>>\n3 0 obj<</Type /Page>>',
    )
    expect(pdfPageCount(pdf)).toBe(2)
    expect(pdfPageCount(new Uint8Array())).toBe(0)
  })
})
