// From a year of answers to the two files a printer takes.
//
// The inside is printed twice. The first time every line of it stands on a page
// of its own, only to learn where the lines break; from that the pages are laid
// out and numbered, and the second printing has the page numbers in its list of
// questions. The renderer is passed in: Cloudflare's in production, the one on
// this machine for a sample, and none at all in a test.

import { bookCoverSize, bookPageSize, type BookSpec } from '../../shared/utils/book-spec'
import type { BookContent, BookFiles } from '../../shared/utils/book-types'
import { checkBook, readPdf } from './book-check'
import { coverHtml } from './book-cover'
import { BOOK_FAMILIES, bookHtml, bookRenderSize, planBook } from './book-html'

/** Inches. The document says the same in its own `@page`, so a renderer that obeys that may ignore it. */
export interface BookRenderSize {
  width: number
  height: number
}

export interface BookTools {
  render: (html: string, size: BookRenderSize) => Promise<Uint8Array>
  /** Base64 woff2 by file name, as for the gazette. */
  fonts: Record<string, string>
}

export async function makeBook(
  content: BookContent,
  spec: BookSpec,
  { render, fonts }: BookTools,
): Promise<BookFiles> {
  const first = await render(bookHtml(content, spec, fonts, null), bookRenderSize(spec, null))
  const starts = readPdf(first).places
  const plan = planBook(content, spec, starts)
  const inside = await render(bookHtml(content, spec, fonts, starts), bookPageSize(spec))
  const pages = readPdf(inside).pages.length
  // Every page is one box, so a different count means the list of questions,
  // the spine and the margins are all wrong. That is ours to mend, not a
  // family's to be told.
  if (pages !== plan.pages.length) {
    throw new Error(`the book was laid out as ${plan.pages.length} pages and printed as ${pages}`)
  }
  const cover = await render(coverHtml(content, spec, fonts, pages), bookCoverSize(spec, pages))
  const problems = checkBook(
    { inside, cover, pictures: plan.pictures, families: BOOK_FAMILIES },
    spec,
  )
  return { inside, cover, pages, problems }
}
