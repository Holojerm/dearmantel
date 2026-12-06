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

  it('counts the pages of a PDF, not the tree they hang from', () => {
    const pdf = new TextEncoder().encode(
      '%PDF-1.4\n1 0 obj<</Type /Pages /Count 2>>\n2 0 obj<</Type /Page /Parent 1 0 R>>\n3 0 obj<</Type /Page>>',
    )
    expect(pdfPageCount(pdf)).toBe(2)
    expect(pdfPageCount(new Uint8Array())).toBe(0)
  })
})
