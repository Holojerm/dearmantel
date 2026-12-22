// The printers' own numbers, as they publish them.

import { describe, expect, it } from 'vitest'

import {
  bookCoverSize,
  bookPageSize,
  bookPagesPadded,
  bookSpineHasText,
  bookSpineWidth,
  LULU_LETTER,
  RPI_8X10,
} from '../shared/utils/book-spec'

describe('the size of a book', () => {
  it('prints past the edge on every side of a page', () => {
    expect(bookPageSize(RPI_8X10)).toEqual({ width: 8.25, height: 10.25 })
    expect(bookPageSize(LULU_LETTER)).toEqual({ width: 8.75, height: 11.25 })
  })

  it('has a wider spine for more pages', () => {
    expect([20, 54, 55, 118, 119, 502].map((pages) => bookSpineWidth(RPI_8X10, pages))).toEqual([
      0.266, 0.266, 0.443, 0.443, 0.62, 1.505,
    ])
    expect([24, 84, 85, 800].map((pages) => bookSpineWidth(LULU_LETTER, pages))).toEqual([
      0.25, 0.25, 0.5, 2.125,
    ])
  })

  it('has a cover of two boards, a spine and the paper that folds round', () => {
    const { width, height } = bookCoverSize(RPI_8X10, 56)
    expect(width).toBeCloseTo(18.443, 4)
    expect(height).toBeCloseTo(11.75, 4)
  })

  it('has words on the spine only when they fit', () => {
    expect(bookSpineHasText(RPI_8X10, 54)).toBe(false)
    expect(bookSpineHasText(RPI_8X10, 56)).toBe(true)
    expect(bookSpineHasText(LULU_LETTER, 80)).toBe(false)
    expect(bookSpineHasText(LULU_LETTER, 82)).toBe(true)
  })

  it('is made up to whole leaves', () => {
    expect([55, 56, 57].map((pages) => bookPagesPadded(RPI_8X10, pages))).toEqual([56, 56, 58])
    expect(bookPagesPadded({ ...RPI_8X10, pages: { min: 20, max: 80, multiple: 4 } }, 57)).toBe(60)
  })

  it.each([RPI_8X10, LULU_LETTER])('keeps everything inside what $printer calls safe', (spec) => {
    for (const side of ['top', 'bottom', 'inside', 'outside'] as const) {
      expect(spec.margins[side]).toBeGreaterThanOrEqual(spec.safe[side])
    }
  })
})
