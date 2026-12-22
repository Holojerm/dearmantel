// What a printer will accept, as numbers. The pages, the cover and the checks
// all read one of these and nothing else, so another printer or another size
// is another object here and not a change to the layout.
//
// Lengths are inches. Page counts are pages, not sheets.

export interface BookSpec {
  /** Kept with an order, so never changed once a book has been printed. */
  id: string
  printer: string
  trim: { width: number; height: number }
  /** What is printed beyond the trim and cut away. */
  bleed: { top: number; bottom: number; inside: number; outside: number }
  /** Nothing that matters may be nearer than this to the cut edge or the spine. */
  safe: { top: number; bottom: number; inside: number; outside: number }
  /** Ours, and wider than `safe`: a glued book does not open flat. */
  margins: { top: number; bottom: number; inside: number; outside: number }
  pages: { min: number; max: number; multiple: number }
  cover: {
    /** One board, larger than the trimmed page. */
    board: { width: number; height: number }
    /** Paper that folds round the board on all four sides. */
    wrap: number
    safe: number
    /** Beside the spine, where the cover bends: no words here. */
    hinge: number
    /** `upTo` pages, this many inches. The first that fits is the one. */
    spines: readonly { upTo: number; width: number }[]
    spineText: { fromPages: number; clear: number }
  }
}

// https://products.api.rpiprint.com/catalog/v1/products.json, product
// BKPH_HCIW_STD_8.000x10.000IN_80C_MT_40_100T_DUL_44 (points there, over 72 here).
export const RPI_8X10: BookSpec = {
  id: 'rpi-8x10-hardcover-dull',
  printer: 'RPI Print',
  trim: { width: 8, height: 10 },
  bleed: { top: 0.125, bottom: 0.125, inside: 0.125, outside: 0.125 },
  safe: { top: 0.125, bottom: 0.125, inside: 0.375, outside: 0.125 },
  margins: { top: 1, bottom: 1.05, inside: 0.9, outside: 0.45 },
  pages: { min: 20, max: 502, multiple: 2 },
  cover: {
    board: { width: 8.25, height: 10.25 },
    wrap: 0.75,
    safe: 0.25,
    hinge: 0.5,
    spines: [
      { upTo: 54, width: 0.266 },
      { upTo: 118, width: 0.443 },
      { upTo: 182, width: 0.62 },
      { upTo: 246, width: 0.797 },
      { upTo: 310, width: 0.974 },
      { upTo: 374, width: 1.151 },
      { upTo: 438, width: 1.33 },
      { upTo: 502, width: 1.505 },
    ],
    // RPI sets no page count for words on a spine. Below 56 pages what is left
    // after its clear edges is a seventh of an inch, too narrow to read.
    spineText: { fromPages: 56, clear: 0.0625 },
  },
}

// Casewrap, 80 lb coated. Bleed, safety, gutter, page and spine-text rules:
// https://assets.lulu.com/media/guides/en/lulu-book-creation-guide.pdf
// Spine widths: https://help.api.lulu.com/en/support/solutions/articles/64000254616
// The board is worked out from the 19.0 x 10.25 in cover its API gives for an
// 8.5 x 8.5 in book of 60 pages: ask it for this size before the first order.
// Lulu publishes no page multiple for a hardcover. Two is a leaf, so it is safe.
export const LULU_LETTER: BookSpec = {
  id: 'lulu-8.5x11-hardcover',
  printer: 'Lulu',
  trim: { width: 8.5, height: 11 },
  bleed: { top: 0.125, bottom: 0.125, inside: 0.125, outside: 0.125 },
  safe: { top: 0.5, bottom: 0.5, inside: 0.625, outside: 0.5 },
  margins: { top: 1.1, bottom: 1.2, inside: 1, outside: 0.55 },
  pages: { min: 24, max: 800, multiple: 2 },
  cover: {
    board: { width: 8.625, height: 11.25 },
    wrap: 0.75,
    safe: 0.75,
    hinge: 0.5,
    spines: [
      { upTo: 84, width: 0.25 },
      { upTo: 140, width: 0.5 },
      { upTo: 168, width: 0.625 },
      { upTo: 194, width: 0.6875 },
      { upTo: 222, width: 0.75 },
      { upTo: 250, width: 0.8125 },
      { upTo: 278, width: 0.875 },
      { upTo: 306, width: 0.9375 },
      { upTo: 334, width: 1 },
      { upTo: 360, width: 1.0625 },
      { upTo: 388, width: 1.125 },
      { upTo: 416, width: 1.1875 },
      { upTo: 444, width: 1.25 },
      { upTo: 472, width: 1.3125 },
      { upTo: 500, width: 1.375 },
      { upTo: 528, width: 1.4375 },
      { upTo: 556, width: 1.5 },
      { upTo: 582, width: 1.5625 },
      { upTo: 610, width: 1.625 },
      { upTo: 638, width: 1.6875 },
      { upTo: 666, width: 1.75 },
      { upTo: 694, width: 1.8125 },
      { upTo: 722, width: 1.875 },
      { upTo: 750, width: 1.9375 },
      { upTo: 778, width: 2 },
      { upTo: 799, width: 2.0625 },
      { upTo: 800, width: 2.125 },
    ],
    // "If your book is 80 pages or fewer, do not include spine text."
    spineText: { fromPages: 81, clear: 0.125 },
  },
}

export const DEFAULT_BOOK_SPEC = RPI_8X10

/** The page as the printer wants the file: the trim and what is cut away. */
export const bookPageSize = (spec: BookSpec) => ({
  width: spec.trim.width + spec.bleed.inside + spec.bleed.outside,
  height: spec.trim.height + spec.bleed.top + spec.bleed.bottom,
})

export const bookSpineWidth = (spec: BookSpec, pages: number): number =>
  (spec.cover.spines.find((spine) => pages <= spine.upTo) ?? spec.cover.spines.at(-1)!).width

/** Back, spine and front as one sheet, with the paper that folds round. */
export const bookCoverSize = (spec: BookSpec, pages: number) => ({
  width: 2 * spec.cover.board.width + bookSpineWidth(spec, pages) + 2 * spec.cover.wrap,
  height: spec.cover.board.height + 2 * spec.cover.wrap,
})

export const bookSpineHasText = (spec: BookSpec, pages: number): boolean =>
  pages >= spec.cover.spineText.fromPages

/** The page count made up to what the printer binds. */
export const bookPagesPadded = (spec: BookSpec, pages: number): number =>
  Math.ceil(pages / spec.pages.multiple) * spec.pages.multiple
