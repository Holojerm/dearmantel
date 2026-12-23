// A year of answers as a printed book: what goes in, and what comes out. The
// pages are laid out by the server (server/utils/book-html.ts) and printed by a
// company behind `BookPrinter` (server/utils/book-printer.ts).

/** A photograph in the book, small enough to carry in the page, with its own shape. */
export interface BookPicture {
  /** A `data:` address. */
  src: string
  width: number
  height: number
  caption: string | null
}

/** One answer, as it is printed. */
export interface BookChapter {
  /** The question as it was asked. Null when they told something nobody asked. */
  question: string | null
  /** The name alone, "Leo", when a member wrote the question. */
  askedBy: string | null
  /** The day it was told, 'YYYY-MM-DD'. */
  toldOn: string
  /** `voice` was spoken, `typed` was typed by them, `page` was written by hand. */
  kind: 'voice' | 'typed' | 'page'
  /** How long they talked. Null when nothing was recorded. */
  seconds: number | null
  /** Who recorded them, by name. Null when they were alone. */
  with: string | null
  /** Their words, exactly, by paragraph. "(cannot make this out)" stays where it is. */
  paragraphs: string[]
  /** The page they wrote, when there is one. Printed whole. */
  page: BookPicture | null
  /** From the family room, chosen for this answer. */
  photos: BookPicture[]
}

export interface BookContent {
  /** What the family calls them: "Rose". */
  name: string
  familyName: string
  title: string
  dedication: string | null
  frontispiece: BookPicture | null
  chapters: BookChapter[]
  /** 'YYYY-MM-DD' of the day the pages were made. */
  madeOn: string
  site: string
}

/** What the printer's own rules, or ours, say about the files. Empty when they may be printed. */
export interface BookProblem {
  code:
    | 'too-few-pages'
    | 'too-many-pages'
    | 'odd-pages'
    | 'page-size'
    | 'font-missing'
    | 'has-links'
    | 'photo-too-small'
    | 'photo-soft'
    | 'cover-size'
  /** `stops`: it cannot be printed. `warns`: it can, and the family is told. */
  level: 'stops' | 'warns'
  /** The chapter it is about, counted from one, when it is about one. */
  chapter: number | null
}

export interface BookFiles {
  inside: Uint8Array
  cover: Uint8Array
  pages: number
  problems: BookProblem[]
}
