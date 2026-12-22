// What stops a book, what only warns, and that the files are read and not trusted.

import { describe, expect, it } from 'vitest'

import { checkBook, picturePixels, readPdf, type BookToCheck } from '../server/utils/book-check'
import { BOOK_FAMILIES } from '../server/utils/book-html'
import { bookCoverSize, bookPageSize, RPI_8X10 } from '../shared/utils/book-spec'
import { fakePdf, picture, type FakePdf } from './book-kit'

const inside = (over: Partial<FakePdf> = {}) =>
  fakePdf({ pages: 56, ...bookPageSize(RPI_8X10), ...over })
const cover = (over: Partial<FakePdf> = {}) =>
  fakePdf({ pages: 1, ...bookCoverSize(RPI_8X10, 56), ...over })
const check = (over: Partial<BookToCheck> = {}) =>
  checkBook(
    { inside: inside(), cover: cover(), pictures: [], families: BOOK_FAMILIES, ...over },
    RPI_8X10,
  )
/** A picture `pixels` wide, printed an inch across. */
const placed = (pixels: number, chapter: number | null = 3) => ({
  picture: picture(pixels, pixels),
  chapter,
  width: 72,
  height: 72,
  caption: [],
})
const stops = (code: string, chapter: number | null = null) => ({ code, level: 'stops', chapter })

describe('what the printer would refuse', () => {
  it('says nothing about a good book', () => {
    expect(check()).toEqual([])
  })

  it('counts the pages', () => {
    const sized = (pages: number) =>
      check({
        inside: inside({ pages }),
        cover: cover(bookCoverSize(RPI_8X10, pages)),
      })
    expect(sized(18)).toEqual([stops('too-few-pages')])
    expect(sized(504)).toEqual([stops('too-many-pages')])
    expect(sized(57)).toEqual([stops('odd-pages')])
  })

  it('measures every page and the cover', () => {
    expect(check({ inside: inside({ width: 8.5, height: 11 }) })).toEqual([stops('page-size')])
    expect(check({ cover: cover(bookCoverSize(RPI_8X10, 54)) })).toEqual([stops('cover-size')])
    expect(check({ cover: cover({ pages: 2 }) })).toEqual([stops('cover-size')])
  })

  it('wants the shapes of every letter in the file', () => {
    const fonts = [
      { name: 'InstrumentSerif-Regular', embedded: true },
      { name: 'Inter-Regular', embedded: true },
      { name: 'Lora-Regular', embedded: false },
    ]
    expect(check({ inside: inside({ fonts }) })).toEqual([stops('font-missing')])
    expect(check({ cover: cover({ fonts }) })).toEqual([stops('font-missing')])
    // Another face printed in place of ours is embedded, and still wrong.
    fonts[2] = { name: 'TimesNewRoman', embedded: true }
    expect(check({ inside: inside({ fonts }) })).toEqual([stops('font-missing')])
  })

  it('allows no links or notes', () => {
    expect(check({ inside: inside({ annotations: ' /Annots [7 0 R]' }) })).toEqual([
      stops('has-links'),
    ])
    expect(check({ inside: inside({ places: new Map([['w0', 2]]) }) })).toEqual([
      stops('has-links'),
    ])
  })

  it('stops a photograph under 150 pixels an inch and warns of one under 220', () => {
    expect(check({ pictures: [placed(220)] })).toEqual([])
    expect(check({ pictures: [placed(219)] })).toEqual([
      { code: 'photo-soft', level: 'warns', chapter: 3 },
    ])
    expect(check({ pictures: [placed(150)] })).toEqual([
      { code: 'photo-soft', level: 'warns', chapter: 3 },
    ])
    expect(check({ pictures: [placed(149)] })).toEqual([stops('photo-too-small', 3)])
    expect(check({ pictures: [placed(100, null)] })).toEqual([stops('photo-too-small')])
  })

  it('measures the photograph itself, not what the page was told', () => {
    const one = placed(100)
    const told = { ...one, picture: { ...one.picture, width: 4000, height: 4000 } }
    expect(check({ pictures: [told] })).toEqual([stops('photo-too-small', 3)])
  })

  it('stops a file it cannot read', () => {
    const codes = check({ inside: new Uint8Array([1, 2, 3]) }).map(({ code }) => code)
    expect(codes).toContain('too-few-pages')
  })
})

describe('reading', () => {
  it('is not misled by a stream that spells an object', () => {
    const trick = '/Type /Page /Annots [1 0 R]\nendobj\n9 0 obj\n<</Type /Page'
    const pdf = new TextDecoder().decode(inside({ pages: 1 }))
    const bytes = new TextEncoder().encode(
      pdf.replace(
        '1 0 obj',
        `8 0 obj\n<</Length ${trick.length}>>\nstream\n${trick}\nendstream\nendobj\n1 0 obj`,
      ),
    )
    const facts = readPdf(bytes)
    expect(facts.pages).toHaveLength(1)
    expect(facts.annotations).toBe(false)
  })

  it('finds the pixels in a JPEG, a PNG and a WebP', () => {
    const src = (type: string, bytes: number[]) =>
      `data:image/${type};base64,${btoa(String.fromCharCode(...bytes))}`
    const letters = (text: string) => [...text].map((letter) => letter.charCodeAt(0))
    expect(picturePixels(picture(640, 480).src)).toEqual({ width: 640, height: 480 })
    const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc2, 0, 17, 8, 1, 0xe0, 2, 0x80, 3]
    expect(picturePixels(src('jpeg', [...jpeg, 0, 0, 0]))).toEqual({ width: 640, height: 480 })
    const webp = [
      ...letters('RIFF'),
      ...[0, 0, 0, 0],
      ...letters('WEBPVP8X'),
      ...[10, 0, 0, 0, 0, 0, 0, 0],
      ...[0x7f, 2, 0, 0xdf, 1, 0, 0, 0],
    ]
    expect(picturePixels(src('webp', webp))).toEqual({ width: 640, height: 480 })
    expect(picturePixels('data:image/gif;base64,R0lGODlh')).toBeNull()
    expect(picturePixels('https://example.com/a.jpg')).toBeNull()
  })
})
