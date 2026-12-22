// The printer that prints nothing still refuses what a real one would.

import { describe, expect, it, vi } from 'vitest'

import { BookRefusedError, bookStops, sampleBookPrinter } from '../server/utils/book-printer'
import { RPI_8X10 } from '../shared/utils/book-spec'
import type { BookProblem } from '../shared/utils/book-types'

const order = (key: string, problems: BookProblem[] = []) => ({
  files: { inside: new Uint8Array(), cover: new Uint8Array(), pages: 56, problems },
  copies: 1,
  to: {
    name: 'Rose Lee',
    line1: '1 Main St',
    line2: null,
    city: 'Caribou',
    state: 'ME',
    zip: '04736',
  },
  idempotencyKey: key,
  description: 'An edition',
})
const small: BookProblem = { code: 'photo-too-small', level: 'stops', chapter: 2 }
const soft: BookProblem = { code: 'photo-soft', level: 'warns', chapter: 4 }

describe('the sample printer', () => {
  it('is a test, holds files to a real printer’s rules, and names no price', async () => {
    expect(sampleBookPrinter.mode).toBe('test')
    expect(sampleBookPrinter.spec).toBe(RPI_8X10)
    expect(await sampleBookPrinter.quote(56, 1)).toEqual({ cents: null, expectedOn: null })
  })

  it('refuses files with something that stops them, and says what', async () => {
    const refused = sampleBookPrinter.createOrder(order('bad', [soft, small]))
    await expect(refused).rejects.toBeInstanceOf(BookRefusedError)
    await expect(refused).rejects.toMatchObject({ problems: [small] })
    expect(await sampleBookPrinter.getOrder('sample_bad')).toBeNull()
  })

  it('takes files with only a warning', async () => {
    expect(bookStops(order('soft', [soft]).files)).toEqual([])
    expect(await sampleBookPrinter.createOrder(order('soft', [soft]))).toMatchObject({
      status: 'kept',
    })
  })

  it('keeps one order for one key, contacts nobody, and lets it be stopped once', async () => {
    const fetched = vi.spyOn(globalThis, 'fetch')
    const first = await sampleBookPrinter.createOrder(order('same'))
    expect(await sampleBookPrinter.createOrder(order('same'))).toEqual(first)
    expect(await sampleBookPrinter.cancelOrder(first.id)).toBe(true)
    expect(await sampleBookPrinter.cancelOrder(first.id)).toBe(false)
    expect(await sampleBookPrinter.getOrder(first.id)).toMatchObject({ status: 'stopped' })
    expect(await sampleBookPrinter.cancelOrder('never')).toBe(false)
    expect(fetched).not.toHaveBeenCalled()
    fetched.mockRestore()
  })

  it('makes at least one copy', async () => {
    await expect(
      sampleBookPrinter.createOrder({ ...order('none'), copies: 0 }),
    ).rejects.toBeInstanceOf(RangeError)
  })
})
