// Where everything in a printed gazette goes: which photos on which page and
// in which column, and where the list of places and the closing words fall.
// Pure, so the page that chooses photos and the server that prints them
// agree, and so the page count is known before anything is rendered.
//
// It works in inches from the stylesheet in gazette-html.ts and estimates how
// captions wrap. The estimates run long on purpose: a page with spare room at
// the bottom prints fine, a page that overflows loses its last lines.

export interface LayoutPhoto {
  id: string
  width: number
  height: number
  caption: string | null
}

export interface GazettePagePlan {
  /** The first page: address panel, masthead and the lead photo. */
  cover?: boolean
  /** Photo ids, down the left column and then the right. */
  columns?: [string[], string[]]
  /** The "Photos" heading, on the first page of them. */
  heading?: boolean
  /** "And n more in the album", under the last photos. */
  more?: number
  /** The words the person posting wrote for this household, before the places. */
  afterword?: boolean
  places?: boolean
  closing?: boolean
}

export interface GazettePlan {
  pages: GazettePagePlan[]
  /**
   * The photo on the front page. Null with photos chosen when the greeting and
   * the lead's caption leave it too little room: it then prints inside.
   */
  leadId: string | null
  /** Tallest the lead photo may be drawn, in inches, given its caption and the greeting. */
  leadMaxHeight: number
  placed: string[]
  /** Chosen photos that did not fit in the pages allowed. */
  leftOut: string[]
  /** How many people's places fit; the rest are not printed. */
  people: number
}

export const GAZETTE = {
  pageHeight: 9.65,
  columnWidth: 3.39,
  photoMaxHeight: 2.9,
  /** Characters of caption to a line, in a column and across the page. */
  columnChars: 38,
  wideChars: 80,
  leadChars: 56,
  /** A lead caption longer than this is set in the text face, not the display face. */
  leadLongAt: 180,
  /**
   * Characters to a line of the greeting and the afterword, across the page.
   * The display face at 14pt sets about 100; 80 still runs long for capitals
   * and wide letters, without costing the lead photo the front page.
   */
  wordsChars: 80,
} as const

const LINE = 0.232
const HEADING = 0.48
const MORE = 0.35
// The closing words, the drawing and the colophon line under them.
const CLOSING = 2.15
const SECTION_GAP = 0.7
// What page one has left under the panel and the masthead.
const LEAD_SPACE = 4.3
// Shortest the lead photo is drawn before it gives the front page up.
const LEAD_MIN = 1.4
// A line of the greeting or the afterword, in the display face.
const WORDS_LINE = 0.26
const GREETING_GAP = 0.24

const wide = (char: string) => (char.codePointAt(0) ?? 0) > 0x2e7f
const units = (word: string) =>
  [...word].reduce((sum, char) => sum + (wide(char) ? 2 : /[A-Z@mwMW]/.test(char) ? 1.4 : 1), 0)

/** How many lines a text takes at `perLine` characters, wrapping at spaces. */
export function wrappedLines(text: string, perLine: number): number {
  let lines = 0
  for (const paragraph of text.split(/\n/)) {
    let used = 0
    lines += 1
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const length = units(word)
      if (used === 0) used = length
      else if (used + 1 + length <= perLine) used += 1 + length
      else {
        lines += 1
        used = length
      }
      // A word longer than the line breaks wherever it must.
      while (used > perLine) {
        lines += 1
        used -= perLine
      }
    }
  }
  return lines
}

const figureHeight = (photo: LayoutPhoto) =>
  Math.min((GAZETTE.columnWidth * photo.height) / photo.width, GAZETTE.photoMaxHeight) +
  0.09 +
  (photo.caption ? wrappedLines(photo.caption, GAZETTE.columnChars) * LINE : 0) +
  0.2 +
  0.26

/** One line per person: "Denver from 2 November, then Chicago from 25 November". */
const placesHeight = (people: string[]) =>
  people.length === 0
    ? 0
    : HEADING +
      people.reduce(
        (sum, stops) => sum + 0.24 + LINE + wrappedLines(stops, GAZETTE.wideChars) * 0.21,
        0,
      )

/** The greeting under the masthead, with the space above it. */
const greetingHeight = (text: string) =>
  text ? GREETING_GAP + wrappedLines(text, GAZETTE.wordsChars) * WORDS_LINE : 0

/** The afterword's heading and its lines. */
const afterwordHeight = (text: string) =>
  text ? HEADING + wrappedLines(text, GAZETTE.wordsChars) * WORDS_LINE : 0

interface Packed {
  columns: [string[], string[]]
  used: [number, number]
  /** The most photos either column takes, so a spread page keeps two even columns. */
  perColumn: number
}

function pack(photos: LayoutPhoto[], maxPages: number, perPage = Infinity) {
  const pages: Packed[] = []
  const room = (index: number) => GAZETTE.pageHeight - MORE - (index === 0 ? HEADING : 0)
  let column: 0 | 1 = 0
  let placed = 0
  for (const photo of photos) {
    const height = figureHeight(photo)
    for (;;) {
      const page = pages.at(-1)
      const count = page ? page.columns[0].length + page.columns[1].length : 0
      if (
        page &&
        count < perPage &&
        page.columns[column].length < page.perColumn &&
        page.used[column] + height <= room(pages.length - 1)
      ) {
        page.columns[column].push(photo.id)
        page.used[column] += height
        placed += 1
        break
      }
      if (page && column === 0 && count < perPage) {
        column = 1
        continue
      }
      if (pages.length >= maxPages) return { pages, placed }
      pages.push({
        columns: [[], []],
        used: [0, 0],
        perColumn: Math.ceil(Math.min(perPage, photos.length - placed) / 2),
      })
      column = 0
    }
  }
  return { pages, placed }
}

export function layoutGazette(input: {
  /** The chosen photos, in the order they should print. */
  photos: LayoutPhoto[]
  leadId: string | null
  /** For each person with places to list, the line that lists them. */
  people: string[]
  maxPages: number
  /** Photos of the month that were not chosen, to say so under the last ones. */
  unchosen?: number
  /** Words for this household at the top of the front page. */
  greeting?: string
  /** Words for this household on the back page. */
  afterword?: string
}): GazettePlan {
  const greeting = input.greeting?.trim() ?? ''
  const afterword = input.afterword?.trim() ?? ''
  const wanted = input.photos.find((photo) => photo.id === input.leadId) ?? input.photos[0] ?? null
  const leadCaption = (photo: LayoutPhoto | null) =>
    !photo?.caption
      ? 0
      : photo.caption.length > GAZETTE.leadLongAt
        ? wrappedLines(photo.caption, GAZETTE.wideChars) * LINE
        : wrappedLines(photo.caption, GAZETTE.leadChars) * 0.285
  const room = LEAD_SPACE - greetingHeight(greeting) - leadCaption(wanted) - 0.4
  // A long greeting with a long caption under the lead leaves no room for the
  // photo: it prints inside with the others, and the greeting keeps the page.
  const lead = room >= LEAD_MIN || !greeting ? wanted : null
  const leadMaxHeight = Math.max(LEAD_MIN, room)
  const rest = input.photos.filter((photo) => photo.id !== lead?.id)

  // A page is always kept back for the places and the closing words.
  const photoPages = Math.max(0, input.maxPages - 2)
  let packed = pack(rest, photoPages)

  // The afterword, then where people were, then the closing words.
  const words = afterwordHeight(afterword)
  const wordsBlock = words ? words + SECTION_GAP : 0
  // People whose places would run off a page of their own are not listed.
  let people = input.people.length
  while (
    people > 0 &&
    wordsBlock + placesHeight(input.people.slice(0, people)) + SECTION_GAP + CLOSING >
      GAZETTE.pageHeight
  ) {
    people -= 1
  }
  const places = placesHeight(input.people.slice(0, people))
  const tail = SECTION_GAP + wordsBlock + places + (places ? SECTION_GAP : 0) + CLOSING

  const spare = (page: Packed, index: number) =>
    GAZETTE.pageHeight - MORE - (index === 0 ? HEADING : 0) - Math.max(...page.used)
  const last = packed.pages.at(-1)
  let merged = !!last && tail <= spare(last, packed.pages.length - 1)
  let split = false

  // Paper has two sides: an odd count becomes even by giving the photos or
  // the last words more room, never by dropping a photo.
  if ((1 + packed.pages.length + (merged ? 0 : 1)) % 2 === 1) {
    const wider = packed.pages.length + 1
    const spread =
      !merged && packed.placed === rest.length && rest.length >= wider
        ? pack(rest, wider, Math.ceil(rest.length / wider))
        : null
    if (merged) merged = false
    else if (spread && spread.placed === rest.length && spread.pages.length === wider) {
      packed = spread
    } else split = true
  }

  const leftOut = rest.slice(packed.placed).map((photo) => photo.id)
  const more = leftOut.length + (input.unchosen ?? 0)
  const pages: GazettePagePlan[] = [{ cover: true }]
  packed.pages.forEach((page, index) => {
    const final = index === packed.pages.length - 1
    pages.push({
      columns: page.columns,
      ...(index === 0 ? { heading: true } : {}),
      ...(final && more ? { more } : {}),
      ...(final && merged
        ? { ...(afterword ? { afterword: true } : {}), places: people > 0, closing: true }
        : {}),
    })
  })
  const said = afterword ? { afterword: true } : {}
  // Last resort, and rare: the last words take two pages, or with nothing to
  // put before them, the back of the last sheet stays blank.
  if (!merged && split)
    pages.push(
      ...(people > 0 || afterword
        ? [{ ...said, places: people > 0 }, { closing: true }]
        : [{ closing: true }, {}]),
    )
  else if (!merged) pages.push({ ...said, places: people > 0, closing: true })
  // No photo page to carry the line: say it with the closing words.
  if (more && packed.pages.length === 0) pages.at(-1)!.more = more

  return {
    pages,
    leadId: lead?.id ?? null,
    leadMaxHeight,
    placed: [...(lead ? [lead.id] : []), ...rest.slice(0, packed.placed).map((photo) => photo.id)],
    leftOut,
    people,
  }
}
