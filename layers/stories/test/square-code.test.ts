// The code is drawn by us, so it is held to what a camera has read: these were
// compared square by square with another encoder, and read back by the
// barcode reader in macOS, on 2026-12-21.

import { describe, expect, it } from 'vitest'

import { squareCode, squareCodeSvg } from '../shared/utils/square-code'

const print = async (text: string) => {
  const rows = squareCode(text)
    .map((row) => row.map(Number).join(''))
    .join('\n')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rows))
  return [...new Uint8Array(digest).slice(0, 6)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

describe('the square code', () => {
  it('is what a camera has read, at every size we could print', async () => {
    expect([
      await print('https://dearmantel.com/tell#K7QM2XPD.2026-12'),
      await print('https://norandeltracker.com/tell#K7QM2XPD.2026-12-and-something-longer'),
      await print('x'.repeat(100)),
      await print('é ü 漢'),
    ]).toEqual(['c6f79f73e99e', '1d3a04b14952', '898a791db8da', 'f98c75943099'])
  })
  it('has its three corners and the empty edge', () => {
    const rows = squareCode('https://dearmantel.com/tell#K7QM2XPD.2026-12')
    expect(rows).toHaveLength(33)
    for (const [x, y] of [
      [0, 0],
      [26, 0],
      [0, 26],
    ] as const) {
      expect(rows[y]!.slice(x, x + 7).every(Boolean)).toBe(true)
      expect(rows[y + 1]!.slice(x + 1, x + 6).some(Boolean)).toBe(false)
    }
    expect(squareCodeSvg('hello', 'x')).toContain('viewBox="0 0 29 29"')
  })
  it('refuses what it cannot hold', () => {
    expect(() => squareCode('x'.repeat(107))).toThrow('square_code_too_long')
  })
})
