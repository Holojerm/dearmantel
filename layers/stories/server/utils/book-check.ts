// The finished files, read back before anybody is shown them. A printer that
// finds a fault refuses the order, or mends the file without asking: adds blank
// pages, or stretches a page to size. So nothing here trusts how the pages were
// made. It opens the PDFs and looks.
//
// It reads a PDF as Chromium writes one: plain objects, with only the streams
// compressed. A file it cannot read has no pages, and stops.

import { bookCoverSize, bookPageSize, type BookSpec } from '../../shared/utils/book-spec'
import type { BookProblem } from '../../shared/utils/book-types'
import { BOOK_SHARP_PPI, type PlacedPicture } from './book-html'

const PT = 72
/** Below this the printer itself complains, and so would anyone looking. */
export const BOOK_POOREST_PPI = 150

// --- Reading a PDF ----------------------------------------------------------

export interface PdfFacts {
  /** Object numbers of the pages, in the order they are printed. */
  pages: number[]
  /** Width and height of each page, in points. */
  boxes: { width: number; height: number }[]
  /** The names of the fonts whose shapes are in the file, and of those whose are not. */
  fonts: { embedded: string[]; missing: string[] }
  /** Links, notes, form fields, scripts: anything that is not ink. */
  annotations: boolean
  /** Named places, and the page each is on, counted from one. */
  places: Map<string, number>
}

const reference = (body: string, key: string) =>
  Number(body.match(new RegExp(`/${key}\\s+(\\d+)\\s+0\\s+R`))?.[1] ?? Number.NaN)
const references = (list: string) =>
  [...list.matchAll(/(\d+)\s+0\s+R/g)].map((found) => Number(found[1]))

/** Every object's dictionary, without the bytes of its stream. */
function objectsOf(bytes: Uint8Array): Map<number, string> {
  const text = new TextDecoder('latin1').decode(bytes)
  const objects = new Map<number, string>()
  const start = /(?:^|[\r\n])(\d+) 0 obj\s/g
  for (let found = start.exec(text); found; found = start.exec(text)) {
    const from = found.index + found[0].length
    const end = text.indexOf('endobj', from)
    if (end < 0) break
    const stream = text.indexOf('stream', from)
    if (stream < 0 || stream > end) {
      objects.set(Number(found[1]), text.slice(from, end))
      start.lastIndex = end
      continue
    }
    // Compressed bytes can spell anything, so they are stepped over by length.
    const head = text.slice(from, stream)
    objects.set(Number(found[1]), head)
    const length = Number(head.match(/\/Length (\d+)(?! \d+ R)/)?.[1] ?? 0)
    const after = text.indexOf('endobj', stream + length)
    if (after < 0) break
    start.lastIndex = after
  }
  return objects
}

const boxOf = (body: string) => {
  const found = body.match(/\/MediaBox\s*\[\s*([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s+([-\d.]+)\s*\]/)
  if (!found) return null
  const [left, bottom, right, top] = found.slice(1).map(Number)
  return { width: right! - left!, height: top! - bottom! }
}

export function readPdf(bytes: Uint8Array): PdfFacts {
  const objects = objectsOf(bytes)
  const bodies = [...objects.values()]
  const catalog = bodies.find((body) => /\/Type\s*\/Catalog\b/.test(body)) ?? ''

  const pages: number[] = []
  const boxes: PdfFacts['boxes'] = []
  const seen = new Set<number>()
  const walk = (id: number, inherited: { width: number; height: number } | null) => {
    const body = objects.get(id)
    if (!body || seen.has(id)) return
    seen.add(id)
    const box = boxOf(body) ?? inherited
    const kids = body.match(/\/Kids\s*\[([^\]]*)\]/)
    if (kids) {
      for (const kid of references(kids[1]!)) walk(kid, box)
    } else if (/\/Type\s*\/Page\b/.test(body)) {
      pages.push(id)
      boxes.push(box ?? { width: 0, height: 0 })
    }
  }
  walk(reference(catalog, 'Pages'), null)

  const embedded: string[] = []
  const missing: string[] = []
  for (const body of bodies) {
    // A composite font names its parts, and the parts are looked at themselves.
    // A Type 3 font is drawn in the file and so cannot be missing from it.
    if (!/\/Type\s*\/Font\b/.test(body) || /\/Subtype\s*\/Type0\b/.test(body)) continue
    const name = (body.match(/\/BaseFont\s*\/([^\s/<>[\]()]+)/)?.[1] ?? 'unnamed').replace(
      /^[A-Z]{6}\+/,
      '',
    )
    const drawn = /\/Subtype\s*\/Type3\b/.test(body)
    const shapes = objects.get(reference(body, 'FontDescriptor')) ?? ''
    ;(drawn || /\/FontFile[23]?\s/.test(shapes) ? embedded : missing).push(name)
  }

  const places = new Map<string, number>()
  const order = new Map(pages.map((id, at) => [id, at + 1]))
  const named = objects.get(reference(catalog, 'Dests')) ?? ''
  for (const [, name, id] of named.matchAll(/\/([^\s/[\]<>()]+)\s*\[\s*(\d+)\s+0\s+R\s*\/XYZ/g)) {
    const on = order.get(Number(id))
    if (on) places.set(name!, on)
  }

  return {
    pages,
    boxes,
    fonts: { embedded: [...new Set(embedded)], missing: [...new Set(missing)] },
    annotations: bodies.some((body) =>
      /\/Annots\b|\/Subtype\s*\/Link\b|\/AcroForm\b|\/JavaScript\b|\/OpenAction\b/.test(body),
    ),
    places,
  }
}

// --- What the pictures really hold ------------------------------------------

/** The pixels in a JPEG, PNG or WebP itself, whatever the page was told. Null when it is none of them. */
export function picturePixels(src: string): { width: number; height: number } | null {
  const comma = src.indexOf(',')
  if (!src.startsWith('data:') || comma < 0) return null
  let bytes: Uint8Array
  try {
    // The size is near the front, but a phone's JPEG may carry a preview before it.
    bytes = Uint8Array.from(atob(src.slice(comma + 1, comma + 1 + 400_000)), (char) =>
      char.charCodeAt(0),
    )
  } catch {
    return null
  }
  const view = new DataView(bytes.buffer)
  const ascii = (at: number, length: number) =>
    String.fromCharCode(...bytes.subarray(at, at + length))
  if (bytes.length > 24 && ascii(1, 3) === 'PNG') {
    return { width: view.getUint32(16), height: view.getUint32(20) }
  }
  if (bytes.length > 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const kind = ascii(12, 4)
    if (kind === 'VP8X') {
      return {
        width: 1 + (view.getUint32(23, true) >>> 8),
        height: 1 + (view.getUint32(26, true) >>> 8),
      }
    }
    if (kind === 'VP8 ') {
      return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff }
    }
    const bits = view.getUint32(21, true)
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) }
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  for (let at = 2; at + 9 < bytes.length;) {
    if (bytes[at] !== 0xff) return null
    const mark = bytes[at + 1]!
    // Start of frame, but not the tables that share its range.
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) {
      return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) }
    }
    at += 2 + view.getUint16(at + 2)
  }
  return null
}

/** Pixels to an inch of paper, the worse of the two ways. */
export function printedPpi(placed: PlacedPicture): number {
  const pixels = picturePixels(placed.picture.src) ?? placed.picture
  return Math.min(pixels.width / (placed.width / PT), pixels.height / (placed.height / PT))
}

// --- The rules --------------------------------------------------------------

const near = (points: number, wanted: number) => Math.abs(points / PT - wanted) <= 0.01

export interface BookToCheck {
  inside: Uint8Array
  cover: Uint8Array
  pictures: readonly PlacedPicture[]
  /** Font families the pages are set in. One that is absent was replaced by another. */
  families: readonly string[]
}

export function checkBook(book: BookToCheck, spec: BookSpec): BookProblem[] {
  const problems: BookProblem[] = []
  const say = (
    code: BookProblem['code'],
    level: BookProblem['level'] = 'stops',
    chapter: number | null = null,
  ) => {
    if (problems.some((each) => each.code === code && each.chapter === chapter)) return
    problems.push({ code, level, chapter })
  }

  const inside = readPdf(book.inside)
  const cover = readPdf(book.cover)
  const pages = inside.pages.length
  if (pages < spec.pages.min) say('too-few-pages')
  if (pages > spec.pages.max) say('too-many-pages')
  if (pages % spec.pages.multiple) say('odd-pages')

  const page = bookPageSize(spec)
  if (!inside.boxes.every((box) => near(box.width, page.width) && near(box.height, page.height))) {
    say('page-size')
  }
  const sheet = bookCoverSize(spec, pages)
  const front = cover.boxes[0]
  if (
    cover.pages.length !== 1 ||
    !front ||
    !near(front.width, sheet.width) ||
    !near(front.height, sheet.height)
  ) {
    say('cover-size')
  }

  // Chromium writes 'Instrument Serif' as InstrumentSerif-Regular.
  const has = (family: string) =>
    inside.fonts.embedded.some((name) => name.startsWith(family.replaceAll(' ', '')))
  if (
    inside.fonts.missing.length ||
    cover.fonts.missing.length ||
    (pages > 0 && !book.families.every(has))
  ) {
    say('font-missing')
  }
  if (inside.annotations || cover.annotations || inside.places.size) say('has-links')

  for (const placed of book.pictures) {
    // A hair of rounding must not turn a sharp photograph into a soft one.
    const ppi = printedPpi(placed) + 0.5
    if (ppi < BOOK_POOREST_PPI) say('photo-too-small', 'stops', placed.chapter)
    else if (ppi < BOOK_SHARP_PPI) say('photo-soft', 'warns', placed.chapter)
  }
  return problems
}
