// The inside of the book as one HTML document.
//
// It is laid out here and not by the browser, because a browser cannot turn a
// margin over from a left-hand page to a right-hand one, put a note beside a
// line, or leave a page for a photograph in the middle of an answer. What only
// a browser knows is where each line breaks. So it is asked that first: every
// word gets a name, every line a page of its own, and the finished PDF says
// which page each name landed on. From then on a line is a line, and the pages
// are counted out in lines.
//
// Their words are always in the serif and ours always in the sans, so nobody
// can take one for the other. Nothing is cut, corrected or left out.

import type { BookSpec } from '../../shared/utils/book-spec'
import { bookPagesPadded, bookPageSize } from '../../shared/utils/book-spec'
import type { BookChapter, BookContent, BookPicture } from '../../shared/utils/book-types'

import { GAZETTE_ART } from '#layers/print/server/utils/gazette-style'
import { escapeHtml, fontFaces, inches } from '#layers/print/server/utils/print-faces'

/** Where each name in the first PDF landed: the name, and its page counted from one. */
export type BookStarts = ReadonlyMap<string, number>

const PT = 72
/** Points between one line of their words and the next. Everything is counted in it. */
const LINE = 19
const WORDS_WIDTH = 352.8
const CAPTION_WIDTH = 320
const CAPTION_LINE = 15.5
const NOTE_GAP = 21.6
/** Lines the question has to itself at the head of an answer. */
const OPENING = 12
/** Points over the list of questions, and between one and the next. */
const CONTENTS_HEAD = 5 * LINE
const CONTENTS_GAP = 13
/** Fewer lines than this on the last page of an answer look like a mistake. */
const LAST_PAGE = 5
/** Pixels an inch at which a photograph is still sharp on paper. */
export const BOOK_SHARP_PPI = 220
/** A photograph with too few pixels is printed smaller, but never smaller than this. */
const SMALLEST = 3 * PT

export const UNCERTAIN = '(cannot make this out)'

const page = (spec: BookSpec) => {
  const wide = (spec.trim.width - spec.margins.inside - spec.margins.outside) * PT
  return {
    /** From the spine edge of the words to the outer edge of the notes. */
    wide,
    note: Math.min(wide - WORDS_WIDTH - NOTE_GAP, 118),
    lines: Math.floor(((spec.trim.height - spec.margins.top - spec.margins.bottom) * PT) / LINE),
  }
}

// --- Words, and the lines they fall into -----------------------------------

interface Word {
  text: string
  /** What stands between it and the word before. */
  before: ' ' | '' | '<wbr>'
  uncertain: boolean
}
interface Paragraph {
  words: Word[]
  indent: boolean
}
interface Line {
  html: string
  indent: boolean
  /** It opens a paragraph, or closes one. */
  opens: boolean
  closes: boolean
  uncertain: boolean
}
type FlowKind = 'words' | 'caption' | 'contents'
interface Flow {
  kind: FlowKind
  paragraphs: Paragraph[]
}

/** Typewriter quotes set as print ones. The words are not touched. */
export const bookQuotes = (text: string): string =>
  text
    .replace(/(^|[\s([—–])"/g, '$1“')
    .replace(/"/g, '”')
    .replace(/(^|[\s([—–“])'(?!\d|em\b|til\b|cause\b|twas\b|tis\b)/gi, '$1‘')
    .replace(/'/g, '’')

const LONGEST_WORD = 24

function wordsOf(text: string): Word[] {
  const words: Word[] = []
  let spaced = false
  for (const part of text.split(/(\(cannot make this out\)|\s+)/)) {
    if (!part) continue
    if (/^\s+$/.test(part)) {
      spaced = true
      continue
    }
    const uncertain = part === UNCERTAIN
    // A line may break after a dash. A word longer than a line has to break somewhere.
    const pieces = uncertain
      ? part.split(' ')
      : (bookQuotes(part).match(/.[^–—/]*[–—/]*/gsu) ?? []).flatMap((piece) => {
          const letters = [...piece]
          if (letters.length <= LONGEST_WORD) return [piece]
          return Array.from({ length: Math.ceil(letters.length / LONGEST_WORD) }, (_, at) =>
            letters.slice(at * LONGEST_WORD, (at + 1) * LONGEST_WORD).join(''),
          )
        })
    pieces.forEach((piece, at) => {
      const before = at ? (uncertain ? ' ' : '<wbr>') : spaced ? ' ' : ''
      words.push({ text: piece, before: words.length ? before : '', uncertain })
    })
    spaced = false
  }
  return words
}

function flowOf(kind: FlowKind, paragraphs: readonly string[]): Flow {
  return {
    kind,
    paragraphs: paragraphs.flatMap((paragraph, index) =>
      paragraph
        .split(/\n+/)
        .map((line, at) => ({
          words: wordsOf(line.trim()),
          indent: kind === 'words' && index > 0 && at === 0,
        }))
        .filter(({ words }) => words.length > 0),
    ),
  }
}

const questionOf = (chapter: BookChapter) =>
  bookQuotes(chapter.question ?? 'Nobody asked for this one')

const picturesOf = (content: BookContent): BookPicture[] => [
  ...(content.frontispiece ? [content.frontispiece] : []),
  ...content.chapters.flatMap((chapter) => [
    ...chapter.photos,
    ...(chapter.page ? [chapter.page] : []),
  ]),
]

interface Flows {
  chapters: Flow[]
  contents: Flow[]
  captions: Flow[]
}
const flowsOf = (content: BookContent): Flows => ({
  chapters: content.chapters.map((chapter) => flowOf('words', chapter.paragraphs)),
  contents: content.chapters.map((chapter) => flowOf('contents', [questionOf(chapter)])),
  captions: picturesOf(content).map((picture) =>
    flowOf('caption', picture.caption ? [picture.caption] : []),
  ),
})
const everyFlow = (flows: Flows) => [...flows.chapters, ...flows.contents, ...flows.captions]

const wordHtml = (word: Word) =>
  word.uncertain ? `<i class="ours">${escapeHtml(word.text)}</i>` : escapeHtml(word.text)

/** The lines of every flow, read back from the first PDF. */
function linesOf(flows: Flow[], starts: BookStarts): Map<Flow, Line[]> {
  let id = 0
  const all = new Map<Flow, Line[]>()
  for (const flow of flows) {
    const lines: Line[] = []
    for (const { words, indent } of flow.paragraphs) {
      let on = -1
      words.forEach((word, at) => {
        const found = starts.get(`w${id}`)
        id += 1
        if (found === undefined) throw new Error('a word of the book has no place in the first PDF')
        if (found === on) {
          const line = lines.at(-1)!
          line.html += (word.before === ' ' ? ' ' : '') + wordHtml(word)
          line.uncertain ||= word.uncertain
          return
        }
        if (at) lines.at(-1)!.closes = false
        lines.push({
          html: wordHtml(word),
          indent: indent && at === 0,
          opens: at === 0,
          closes: true,
          uncertain: word.uncertain,
        })
        on = found
      })
    }
    all.set(flow, lines)
  }
  return all
}

/**
 * How many lines go on each page. A page may be left up to four lines short to
 * keep the first or last line of a paragraph from standing alone, and to give
 * the last page enough to look meant.
 */
export function bookBreaks(
  lines: readonly { opens: boolean; closes: boolean }[],
  first: number,
  full: number,
): number[] {
  const count = lines.length
  const best: { cost: number; next: number }[] = Array.from({ length: count + 1 }, () => ({
    cost: 0,
    next: count,
  }))
  const from = (start: number, room: number) => {
    let choice = { cost: Number.POSITIVE_INFINITY, next: count }
    for (
      let end = Math.min(count, start + room);
      end > start && end >= start + room - 4;
      end -= 1
    ) {
      choice = better(choice, start, end, room)
    }
    if (count - start <= room) choice = better(choice, start, count, room)
    return choice
  }
  const better = (
    choice: { cost: number; next: number },
    start: number,
    end: number,
    room: number,
  ) => {
    let cost = best[end]!.cost
    if (end === count) {
      if (start > 0 && end - start < LAST_PAGE) cost += 100
    } else {
      cost += (room - (end - start)) ** 2
      const above = lines[end - 1]!
      const below = lines[end]!
      if (above.opens && !above.closes) cost += 60
      if (below.closes && !below.opens) cost += 60
    }
    return cost < choice.cost ? { cost, next: end } : choice
  }
  for (let start = count - 1; start > 0; start -= 1) best[start] = from(start, full)
  if (!count) return [0]
  const pages: number[] = []
  let at = 0
  let step = from(0, first)
  while (at < count) {
    pages.push(step.next - at)
    at = step.next
    step = best[at]!
  }
  return pages
}

// --- Photographs ------------------------------------------------------------

export interface PlacedPicture {
  picture: BookPicture
  /** Counted from one. Null for the photograph opposite the title. */
  chapter: number | null
  /** Points. */
  width: number
  height: number
  caption: Line[]
}

/** The largest it can be printed: at its own shape, and never past what its pixels can bear. */
export function bookPictureSize(
  picture: BookPicture,
  maxWidth: number,
  maxHeight: number,
): { width: number; height: number } {
  const fits = Math.min(maxWidth / picture.width, maxHeight / picture.height)
  const sharp = PT / BOOK_SHARP_PPI
  const smallest = SMALLEST / Math.max(picture.width, picture.height)
  const scale = Math.min(fits, Math.max(sharp, smallest))
  return { width: picture.width * scale, height: picture.height * scale }
}

const captionHeight = (caption: Line[]) => (caption.length ? 9 + caption.length * CAPTION_LINE : 0)

// --- Which page holds what --------------------------------------------------

type Page =
  | { kind: 'blank' | 'title' | 'dedication' | 'made' | 'closing' }
  | { kind: 'contents'; rows: { index: number; lines: Line[] }[] }
  | { kind: 'plate'; placed: PlacedPicture }
  | {
      kind: 'words'
      index: number
      opens: boolean
      lines: Line[]
      under: PlacedPicture | null
    }

export interface BookPlan {
  pages: Page[]
  /** The page each answer opens on, by its place in the book. */
  opensOn: number[]
  pictures: PlacedPicture[]
  /** Pages with something nobody could make out. */
  uncertainOn: number[]
}

export function planBook(content: BookContent, spec: BookSpec, starts: BookStarts): BookPlan {
  const { wide, lines: full } = page(spec)
  const flows = flowsOf(content)
  const lines = linesOf(everyFlow(flows), starts)
  const captions = new Map(
    picturesOf(content).map((picture, at) => [picture, lines.get(flows.captions[at]!)!]),
  )
  const place = (
    picture: BookPicture,
    index: number | null,
    maxWidth: number,
    room: number,
  ): PlacedPicture => {
    const caption = captions.get(picture)!
    return {
      picture,
      chapter: index === null ? null : index + 1,
      ...bookPictureSize(picture, maxWidth, room - captionHeight(caption)),
      caption,
    }
  }
  const plate = (picture: BookPicture, index: number | null): Page => ({
    kind: 'plate',
    placed: place(picture, index, wide, full * LINE),
  })

  /** Under the words, when there is room for it to be seen. */
  const under = (picture: BookPicture, index: number, used: number): PlacedPicture | null => {
    const small = place(picture, index, WORDS_WIDTH, (full - used - 1.5) * LINE)
    const whole = place(picture, index, WORDS_WIDTH, full * LINE)
    return small.width > whole.width * 0.8 ? small : null
  }

  /**
   * One answer's pages after its first photograph, if `facing`, has gone on the
   * left-hand page before it. With `last`, another goes under the closing words.
   */
  const answer = (index: number, facing: boolean, last: boolean): Page[] | null => {
    const chapter = content.chapters[index]!
    const words = lines.get(flows.chapters[index]!)!
    const photos = chapter.photos.slice(facing ? 1 : 0)
    const pages: Page[] = []
    let first = full - OPENING
    if (chapter.page) {
      // The question alone, then the page as it was written, then the same words in type.
      const beneath = last && photos[0] ? under(photos[0], index, OPENING - 1) : null
      if (last && !beneath) return null
      if (beneath) photos.shift()
      pages.push({ kind: 'words', index, opens: true, lines: [], under: beneath })
      pages.push(plate(chapter.page, index))
      first = full
    }
    let at = 0
    // A page nobody has typed out yet is still printed, by itself.
    const counts = chapter.page && !words.length ? [] : bookBreaks(words, first, full)
    counts.forEach((count, turn) => {
      // A left-hand page inside a long answer is the best place for a photograph.
      if (turn && pages.length % 2 === 1 && photos.length > (last && !chapter.page ? 1 : 0)) {
        pages.push(plate(photos.shift()!, index))
      }
      const opens = turn === 0 && !chapter.page
      const ends = turn === counts.length - 1
      const beneath =
        ends && last && !chapter.page && photos[0]
          ? under(photos.shift()!, index, count + (opens ? OPENING : 0))
          : null
      pages.push({
        kind: 'words',
        index,
        opens,
        lines: words.slice(at, at + count),
        under: beneath,
      })
      at += count
    })
    const ending = pages.at(-1)!
    if (last && !chapter.page && ending.kind === 'words' && !ending.under) return null
    return [...pages, ...photos.map((photo) => plate(photo, index))]
  }

  // Every answer opens on a right-hand page. What that costs is blank left-hand
  // ones, so the ways to place the photographs are tried and the fewest win.
  // `free`: the left-hand page before this answer has nothing on it.
  interface Way {
    cost: number
    pages: Page[]
  }
  const known = new Map<string, Way>()
  const from = (index: number, free: boolean): Way => {
    if (index === content.chapters.length) {
      return { cost: free ? 1 : 0, pages: free ? [{ kind: 'blank' }] : [] }
    }
    const key = `${index}${free}`
    const seen = known.get(key)
    if (seen) return seen
    const { photos } = content.chapters[index]!
    let best: Way | null = null
    for (const facing of free && photos.length ? [true, false] : [false]) {
      for (const last of photos.length > (facing ? 1 : 0) ? [true, false] : [false]) {
        const own = answer(index, facing, last)
        if (!own) continue
        const before: Page[] = facing ? [plate(photos[0]!, index)] : free ? [{ kind: 'blank' }] : []
        const rest = from(index + 1, own.length % 2 === 1)
        // Left over at the end, a photograph on a left-hand page would seem to
        // belong to the next question, which it faces.
        const trailing = own.at(-1)!.kind !== 'plate' ? 0 : own.length % 2 ? 0.4 : 2
        const cost = rest.cost + trailing + (free && !facing ? 1 : 0)
        if (!best || cost < best.cost) best = { cost, pages: [...before, ...own, ...rest.pages] }
      }
    }
    known.set(key, best!)
    return best!
  }

  const contents: { index: number; lines: Line[] }[][] = [[]]
  let used = CONTENTS_HEAD
  flows.contents.forEach((flow, index) => {
    const row = { index, lines: lines.get(flow)! }
    if (used + row.lines.length * LINE > full * LINE) {
      contents.push([])
      used = 0
    }
    contents.at(-1)!.push(row)
    used += row.lines.length * LINE + CONTENTS_GAP
  })

  const pages: Page[] = [
    { kind: 'blank' },
    content.frontispiece ? plate(content.frontispiece, null) : { kind: 'blank' },
    { kind: 'title' },
    ...(content.dedication?.trim()
      ? ([{ kind: 'blank' }, { kind: 'dedication' }] satisfies Page[])
      : []),
    { kind: 'made' },
    ...contents.map((rows): Page => ({ kind: 'contents', rows })),
  ]
  pages.push(...from(0, pages.length % 2 === 1).pages, { kind: 'closing' })
  while (pages.length < bookPagesPadded(spec, pages.length)) pages.push({ kind: 'blank' })

  const opensOn: number[] = []
  const uncertainOn: number[] = []
  const pictures: PlacedPicture[] = []
  pages.forEach((each, at) => {
    if (each.kind === 'plate') pictures.push(each.placed)
    if (each.kind !== 'words') return
    if (each.opens) opensOn[each.index] = at + 1
    if (each.under) pictures.push(each.under)
    if (each.lines.some((line) => line.uncertain)) uncertainOn.push(at + 1)
  })
  return { pages, opensOn, pictures, uncertainOn }
}

// --- What we say ------------------------------------------------------------

const MONTHS =
  'January February March April May June July August September October November December'.split(' ')
const dayOf = (day: string) => {
  const [year, month, date] = day.split('-').map(Number)
  return `${date} ${MONTHS[month! - 1]} ${year}`
}
const monthOf = (day: string) => dayOf(day).replace(/^\d+ /, '')

/** "2026", or "2026 to 2027". */
export function bookYears(content: BookContent): string {
  const years = content.chapters.map(({ toldOn }) => toldOn.slice(0, 4)).toSorted()
  const first = years[0] ?? content.madeOn.slice(0, 4)
  const last = years.at(-1) ?? first
  return first === last ? first : `${first} to ${last}`
}

/** "the Lee family", but "The Lees" for a family that brought its own article. */
export const bookFamily = (familyName: string): string => {
  const name = familyName.trim()
  if (/^(the|our|my)\s/i.test(name)) return name
  return /\sfamily$/i.test(name) ? `the ${name}` : `the ${name} family`
}

function lengthOf(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (minutes < 1) return 'Less than a minute'
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [
    hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : '',
    rest ? `${rest} ${rest === 1 ? 'minute' : 'minutes'}` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

/** The few notes beside an answer that are ours. */
function notesOf(chapter: BookChapter): string[] {
  const notes = [dayOf(chapter.toldOn)]
  if (chapter.kind === 'voice') {
    if (chapter.seconds !== null) notes.push(`${lengthOf(chapter.seconds)}, out loud`)
    if (chapter.with) notes.push(`with ${bookQuotes(chapter.with)}`)
  } else {
    notes.push(chapter.kind === 'page' ? 'Written by hand' : 'Typed')
  }
  return notes
}

// --- The page itself --------------------------------------------------------

// Print has no colour modes and no token layer: the inks are DESIGN.md's
// light-mode ones, as in the gazette. Nothing anyone is meant to read is set
// smaller than 10.5 points.
const CSS = `
* { box-sizing: border-box; margin: 0; padding: 0; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { font-family: 'Inter', 'Noto Sans', sans-serif; font-size: 11pt; line-height: 16.5pt; color: #57534e; font-kerning: normal; }
p, i, b { font: inherit; }
.words { width: ${WORDS_WIDTH}pt; font-family: 'Lora', 'Noto Serif', serif; font-size: 12.5pt; line-height: ${LINE}pt; color: #1c1917; font-variant-ligatures: common-ligatures; }
.caption { width: ${CAPTION_WIDTH}pt; font-family: 'Lora', 'Noto Serif', serif; font-style: italic; font-size: 11pt; line-height: ${CAPTION_LINE}pt; color: #44403c; }
.contents { width: 430pt; font-family: 'Instrument Serif', 'Noto Serif', serif; font-size: 16pt; line-height: ${LINE}pt; color: #1c1917; }
.ours { font-family: 'Inter', 'Noto Sans', sans-serif; font-style: normal; font-size: 0.84em; color: #57534e; }
`

const LAYOUT = `
.page { position: relative; overflow: hidden; break-after: page; break-inside: avoid; }
.page:last-child { break-after: auto; }
.page > * { position: absolute; }
.l { white-space: nowrap; }
.in { padding-left: 15pt; }
.display { font-family: 'Instrument Serif', 'Noto Serif', serif; font-weight: 400; color: #1c1917; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.question { text-wrap: balance; }
.month { font-size: 10.5pt; line-height: ${LINE}pt; }
.asked { margin-top: 9pt; letter-spacing: 0; font: 11pt/${LINE}pt 'Inter', 'Noto Sans', sans-serif; color: #57534e; }
.note { font-size: 10.5pt; line-height: 15pt; overflow-wrap: anywhere; }
.folio { font-size: 10.5pt; line-height: 12pt; }
img { display: block; }
.caption { margin-top: 9pt; }
.row { display: flex; margin-bottom: ${CONTENTS_GAP}pt; }
.row .at { width: 42pt; flex: none; font-size: 10.5pt; line-height: ${LINE + 1}pt; color: #57534e; }
.plain p + p { margin-top: 9pt; }
.theirs { font-family: 'Lora', 'Noto Serif', serif; font-size: 12.5pt; color: #1c1917; }
svg { display: block; overflow: visible; }
.k { fill: #292524; } .b { fill: #f8d5cb; }
svg .l { fill: none; stroke: #292524; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
.po { fill: #fff; stroke: #292524; stroke-width: 3; stroke-linejoin: round; }
.co { fill: #db6a4b; stroke: #292524; stroke-width: 3; stroke-linejoin: round; }
`

const pt = (value: number) => `${value.toFixed(2)}pt`

export const BOOK_FAMILIES = ['Instrument Serif', 'Inter', 'Lora'] as const

const document = (title: string, fonts: Record<string, string>, css: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>${fontFaces(fonts, [...BOOK_FAMILIES])}
${css}</style></head><body>${body}</body></html>`

/**
 * One line fits on a page and two do not, so the page a word is on is the line
 * it is on. Paragraphs stand in columns side by side: Chromium's time to name
 * the words grows with the pages, and one after another a long book took minutes.
 */
const COLUMN = 6.2
const COLUMNS = 16
const STRIP = { width: COLUMN * COLUMNS, height: 0.36 }

/** The size `render` is told, for each of the two documents. */
export const bookRenderSize = (spec: BookSpec, starts: BookStarts | null) =>
  starts ? bookPageSize(spec) : STRIP

function stripHtml(content: BookContent, fonts: Record<string, string>): string {
  let id = 0
  const paragraphs = everyFlow(flowsOf(content)).flatMap((flow) =>
    flow.paragraphs.map(({ words, indent }) => {
      const html = words.map((word) => {
        const named = `${word.before}<b id="w${id}">${wordHtml(word)}</b>`
        id += 1
        return named
      })
      return {
        html: `<p class="${flow.kind}"${indent ? ' style="text-indent:15pt"' : ''}>${html.join('')}</p>`,
        upTo: id,
      }
    }),
  )
  const columns: string[] = Array.from({ length: COLUMNS }, () => '')
  let before = 0
  for (const { html, upTo } of paragraphs) {
    columns[Math.floor((before / id) * COLUMNS)] += html
    before = upTo
  }
  // Chromium names a place in the PDF only when something in the page links to it.
  const links = Array.from({ length: id }, (_, at) => `<a href="#w${at}"></a>`).join('')
  return document(
    content.title,
    fonts,
    `@page { size: ${inches(STRIP.width)} ${inches(STRIP.height)}; margin: 0; }
${CSS}.strip { display: flex; break-before: page; } .column { width: ${inches(COLUMN)}; flex: none; }
p { orphans: 1; widows: 1; text-wrap: pretty; } p.contents { text-wrap: balance; } b { white-space: nowrap; }`,
    `<div>${links}</div>
<div class="strip">${columns.map((column) => `<div class="column">${column}</div>`).join('\n')}</div>`,
  )
}

/** Said of this book, and so true of this book. */
function spokenShare({ chapters }: BookContent): string {
  const spoken = chapters.filter(({ kind }) => kind === 'voice').length
  if (spoken === chapters.length) return spoken === 1 ? 'The answer was' : 'The answers were'
  if (spoken === 1) return 'One of the answers was'
  return spoken * 2 > chapters.length ? 'Most of the answers were' : 'Some of the answers were'
}

/** "page 25", "pages 3 and 25", "pages 3, 9 and 25". */
const pagesNamed = (pages: number[]) =>
  pages.length > 1
    ? `pages ${pages.slice(0, -1).join(', ')} and ${pages.at(-1)}`
    : `page ${pages[0]}`

const lineHtml = (line: Line) => `<div class="l${line.indent ? ' in' : ''}">${line.html}</div>`

function pictureHtml(placed: PlacedPicture): string {
  const { picture, width, height, caption } = placed
  return `<img alt="" src="${picture.src}" style="width:${pt(width)};height:${pt(height)}">${
    caption.length ? `<div class="caption">${caption.map(lineHtml).join('')}</div>` : ''
  }`
}

/** A long question is set smaller, so that its answer always begins on the same line. */
const questionSize = (question: string) =>
  question.length > 130 ? 25 : question.length > 90 ? 30 : question.length > 60 ? 34 : 40

export function bookHtml(
  content: BookContent,
  spec: BookSpec,
  fonts: Record<string, string>,
  starts: BookStarts | null,
): string {
  if (!starts) return stripHtml(content, fonts)
  const plan = planBook(content, spec, starts)
  const { wide, note, lines: full } = page(spec)
  const size = bookPageSize(spec)
  const top = (spec.bleed.top + spec.margins.top) * PT
  const inside = (spec.bleed.inside + spec.margins.inside) * PT
  const family = bookFamily(content.familyName)
  const name = escapeHtml(bookQuotes(content.name))
  const site = escapeHtml(content.site)
  const has = (kind: BookChapter['kind']) => content.chapters.some((each) => each.kind === kind)

  /** A block `x` points out from the spine edge of the words and `width` wide, on either hand. */
  const block = (at: number, x: number, y: number, width: number, html: string, kind = '') =>
    `<div${kind ? ` class="${kind}"` : ''} style="${at % 2 ? 'left' : 'right'}:${pt(inside + x)};top:${pt(top + y)};width:${pt(width)}">${html}</div>`
  const folio = (at: number) =>
    `<div class="folio" style="${at % 2 ? 'right' : 'left'}:${pt((spec.bleed.outside + spec.margins.outside) * PT)};bottom:${pt((spec.bleed.bottom + spec.margins.bottom) * PT - 40)}">${at}</div>`

  const words = (each: Page & { kind: 'words' }, at: number) => {
    const chapter = content.chapters[each.index]!
    const question = questionOf(chapter)
    const from = each.opens ? OPENING * LINE : 0
    const below = from + each.lines.length * LINE
    return [
      each.opens
        ? block(at, 0, 0, wide, `<p class="month">${monthOf(chapter.toldOn)}</p>`) +
          block(
            at,
            0,
            1.6 * LINE,
            wide,
            `<h2 class="display question" style="font-size:${questionSize(question)}pt;line-height:${Math.round(questionSize(question) * 1.08)}pt">${escapeHtml(question)}</h2>${chapter.askedBy ? `<p class="asked">Asked by ${escapeHtml(bookQuotes(chapter.askedBy))}</p>` : ''}`,
          ) +
          block(
            at,
            WORDS_WIDTH + NOTE_GAP,
            from + 3.5,
            note,
            notesOf(chapter)
              .map((line) => `<p>${escapeHtml(line)}</p>`)
              .join(''),
            'note',
          )
        : '',
      each.lines.length
        ? block(at, 0, from, WORDS_WIDTH, each.lines.map(lineHtml).join(''), 'words')
        : '',
      each.under
        ? block(
            at,
            0,
            below + (each.lines.length ? 1.2 * LINE : 0),
            WORDS_WIDTH,
            pictureHtml(each.under),
          )
        : '',
      folio(at),
    ].join('')
  }

  const inner = (each: Page, at: number): string => {
    switch (each.kind) {
      case 'blank':
        return ''
      case 'plate': {
        const { width, height, caption } = each.placed
        const spare = full * LINE - height - captionHeight(caption)
        return block(at, 0, spare * 0.4, width, pictureHtml(each.placed))
      }
      case 'title':
        return (
          block(
            at,
            0,
            5 * LINE,
            wide,
            `<h1 class="display" style="font-size:${content.title.length > 40 ? 44 : 64}pt;line-height:1.02;text-wrap:balance">${escapeHtml(bookQuotes(content.title))}</h1>`,
          ) +
          block(
            at,
            0,
            (full - 2) * LINE,
            wide,
            `<p>${bookYears(content)}</p><p>Asked by ${escapeHtml(bookQuotes(family))}</p>`,
          )
        )
      case 'dedication':
        return block(
          at,
          0,
          9 * LINE,
          WORDS_WIDTH,
          `<p class="theirs" style="font-style:italic;font-size:14pt;line-height:22pt;white-space:pre-line;overflow-wrap:anywhere">${escapeHtml(bookQuotes(content.dedication!.trim()))}</p>`,
        )
      case 'made':
        return block(
          at,
          0,
          9 * LINE,
          300,
          `<h2 class="display" style="font-size:22pt;line-height:26pt;margin-bottom:12pt">How this book was made</h2>
<p>${name} was asked one question a month.</p>
${has('voice') ? `<p>${spokenShare(content)} spoken and recorded. Somebody in the family listened to each recording and checked it against the words here.</p>` : ''}
${has('page') ? `<p>What was written by hand is printed as it was written${content.chapters.every(({ page, paragraphs }) => !page || paragraphs.length) ? ', with the same words in type beside it' : ''}.</p>` : ''}
<p>Whoever wrote the words down was asked to add nothing and tidy nothing.</p>
<p class="theirs">This is the type for what ${name} said.</p>
<p>This is the type for what we say.</p>`,
          'plain',
        )
      case 'contents':
        return block(
          at,
          0,
          0,
          wide,
          `${plan.pages[at - 2]?.kind === 'contents' ? '' : `<h2 class="display" style="font-size:30pt;line-height:${3 * LINE}pt;height:${CONTENTS_HEAD}pt">The questions</h2>`}
${each.rows.map(({ index, lines }) => `<div class="row"><p class="at">${plan.opensOn[index]}</p><div class="contents">${lines.map(lineHtml).join('')}</div></div>`).join('\n')}`,
        )
      case 'closing': {
        const uncertain = plan.uncertainOn
        return (
          block(at, 0, 5 * LINE, 190, GAZETTE_ART.mantel) +
          block(
            at,
            0,
            13 * LINE,
            320,
            `<p>Asked by ${escapeHtml(bookQuotes(family))}, ${bookYears(content)}.</p>
${has('voice') ? `<p>The recordings are kept in the family’s room at ${site}. Anyone in the family can hear them there, and keep a copy.</p>` : ''}
${uncertain.length ? `<p>Where it says ${UNCERTAIN}, on ${pagesNamed(uncertain)}, nobody could. If you know what was said, tell the others.</p>` : ''}
<p>Made with Dear Mantel on ${dayOf(content.madeOn)}.</p>`,
            'plain',
          )
        )
      }
      case 'words':
        return words(each, at)
    }
  }

  return document(
    content.title,
    fonts,
    `@page { size: ${inches(size.width)} ${inches(size.height)}; margin: 0; }
${CSS}${LAYOUT}.page { width: ${inches(size.width)}; height: ${inches(size.height)}; }`,
    plan.pages
      .map((each, index) => `<section class="page">${inner(each, index + 1)}</section>`)
      .join('\n'),
  )
}
