// Small books to test the real one with, and a renderer that is not a browser:
// it sets words by counting letters and writes just enough of a PDF to be read.

import type { BookChapter, BookContent, BookPicture } from '../shared/utils/book-types'

export const chapter = (over: Partial<BookChapter> = {}): BookChapter => ({
  question: 'What did your kitchen smell like?',
  askedBy: null,
  toldOn: '2026-03-08',
  kind: 'voice',
  seconds: 250,
  with: 'Leo',
  paragraphs: ['Onions. And the dog.'],
  page: null,
  photos: [],
  ...over,
})

export const book = (over: Partial<BookContent> = {}): BookContent => ({
  name: 'Odile',
  familyName: 'Pike',
  title: 'What Odile Told Us',
  dedication: null,
  frontispiece: null,
  chapters: [chapter()],
  madeOn: '2026-12-13',
  site: 'dearmantel.com',
  ...over,
})

/** `count` words of talk, a paragraph at every sixtieth. */
export function talk(count: number): string[] {
  const some = 'and then she went down to the river again because nobody had told her'.split(' ')
  const paragraphs: string[] = []
  for (let at = 0; at < count; at += 60) {
    const words = Array.from({ length: Math.min(60, count - at) }, (_, i) => some[(at + i) % 14]!)
    paragraphs.push(`${words.join(' ')}.`)
  }
  return paragraphs
}

/** A PNG's first bytes: as much of one as says how large it is. */
export function picture(width: number, height: number, caption: string | null = null): BookPicture {
  const bytes = new Uint8Array(33)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return {
    src: `data:image/png;base64,${btoa(String.fromCharCode(...bytes))}`,
    width,
    height,
    caption,
  }
}

export interface FakePdf {
  pages: number
  /** Inches. */
  width: number
  height: number
  places?: Map<string, number>
  annotations?: string
  fonts?: { name: string; embedded: boolean }[]
}

const FONTS = ['InstrumentSerif-Regular', 'Inter-Regular', 'Lora-Regular'].map((name) => ({
  name,
  embedded: true,
}))

export function fakePdf(of: FakePdf): Uint8Array {
  const kids = Array.from({ length: of.pages }, (_, at) => 100 + at)
  const objects = [
    `1 0 obj\n<</Type /Catalog /Pages 2 0 R /Dests 3 0 R>>\nendobj`,
    `2 0 obj\n<</Type /Pages /Count ${of.pages} /Kids [${kids.map((id) => `${id} 0 R`).join(' ')}]>>\nendobj`,
    `3 0 obj\n<<${[...(of.places ?? [])].map(([name, on]) => `/${name} [${99 + on} 0 R /XYZ 0 26 0]`).join('\n')}>>\nendobj`,
    ...(of.fonts ?? FONTS).flatMap(({ name, embedded }, at) => [
      `${10 + 2 * at} 0 obj\n<</Type /Font /Subtype /CIDFontType2 /BaseFont /AAAAAA+${name} /FontDescriptor ${11 + 2 * at} 0 R>>\nendobj`,
      `${11 + 2 * at} 0 obj\n<</Type /FontDescriptor${embedded ? ' /FontFile2 9 0 R' : ''}>>\nendobj`,
    ]),
    ...kids.map(
      (id) =>
        `${id} 0 obj\n<</Type /Page /Parent 2 0 R /MediaBox [0 0 ${of.width * 72} ${of.height * 72}]${of.annotations ?? ''}>>\nendobj`,
    ),
  ]
  return new TextEncoder().encode(`%PDF-1.4\n${objects.join('\n')}\n%%EOF`)
}

const LETTERS = { words: 56, caption: 60, contents: 80 }

/** Prints any of the three documents a book is made of, and keeps what it was given. */
export function fakeRenderer() {
  const printed: string[] = []
  const render = async (html: string, size: { width: number; height: number }) => {
    printed.push(html)
    if (!html.includes('id="w0"')) {
      const pages = html.match(/<section class="page">/g)?.length ?? 1
      return fakePdf({ pages, ...size })
    }
    // One line to a page, as the narrow first printing has it.
    const places = new Map<string, number>()
    let line = 1
    for (const [, kind, paragraph] of html.matchAll(
      /<p class="(words|caption|contents)"[^>]*>(.*?)<\/p>/gs,
    )) {
      line += 1
      let used = 0
      for (const [, id, word] of paragraph!.matchAll(/<b id="(w\d+)">(.*?)<\/b>/gs)) {
        const letters = word!.replace(/<[^>]+>/g, '').length + 1
        if (used && used + letters > LETTERS[kind as keyof typeof LETTERS]) {
          line += 1
          used = 0
        }
        used += letters
        places.set(id!, line)
      }
    }
    return fakePdf({ pages: line, ...size, places })
  }
  return { render, printed }
}

/** The pages of a printed document, one string each. */
export const pagesOf = (html: string): string[] =>
  html.slice(html.indexOf('<section class="page">')).split('<section class="page">').slice(1)

/** What a reader would read, without the markup. */
export const read = (html: string): string =>
  html
    .replace(/<\/(div|p|h1|h2)>/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replace(/\s+/g, ' ')
    .trim()
