// Quick upload in the family room: how many photos go at once, which failures
// are sent again and after how long, and who has the flag. Pure, no browser.

import { describe, expect, it } from 'vitest'

import { quickUploadFor } from '../shared/utils/quick-upload'
import {
  UPLOAD_ATTEMPTS,
  createGate,
  failedStatus,
  retryAfterSeconds,
  sendWithRetries,
  waitBeforeNextTry,
  worthTryingAgain,
} from '../shared/utils/upload-pace'

const refusal = (status: number, retryAfter?: string) =>
  Object.assign(new Error(`HTTP ${status}`), {
    status,
    response: { headers: new Headers(retryAfter ? { 'retry-after': retryAfter } : {}) },
  })

describe('createGate', () => {
  it('runs no more than its limit at once, and every task in the end', async () => {
    const gate = createGate(3)
    let running = 0
    let most = 0
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        gate.run(async () => {
          running += 1
          most = Math.max(most, running)
          await new Promise((resolve) => setTimeout(resolve, 2 + (index % 3)))
          running -= 1
          return index
        }),
      ),
    )
    expect(results).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
    expect(most).toBe(3)
    expect(gate.running).toBe(0)
  })

  it('starts waiting tasks in the order they came', async () => {
    const gate = createGate(1)
    const order: number[] = []
    await Promise.all(
      [1, 2, 3].map((n) =>
        gate.run(async () => {
          order.push(n)
          await new Promise((resolve) => setTimeout(resolve, 1))
        }),
      ),
    )
    expect(order).toEqual([1, 2, 3])
  })

  it('frees its place when a task fails', async () => {
    const gate = createGate(1)
    await expect(gate.run(() => Promise.reject(new Error('no')))).rejects.toThrow('no')
    expect(gate.running).toBe(0)
    expect(await gate.run(async () => 'next')).toBe('next')
  })
})

describe('which failures are sent again', () => {
  it('reads the status, or 0 when nothing answered', () => {
    expect(failedStatus(refusal(503))).toBe(503)
    expect(failedStatus({ statusCode: 429 })).toBe(429)
    expect(failedStatus(new TypeError('Load failed'))).toBe(0)
    expect(failedStatus(undefined)).toBe(0)
  })

  it('sends again after no answer, a timeout, too many at once or the server’s trouble', () => {
    for (const status of [0, 408, 429, 500, 502, 503]) expect(worthTryingAgain(status)).toBe(true)
  })

  it('does not send again what the room refused', () => {
    // Not a photo, not in that family, the family is closed, the room is full.
    for (const status of [400, 403, 404, 409, 413]) expect(worthTryingAgain(status)).toBe(false)
  })

  it('waits what the server asked, within a minute, else 1, 2, 4 seconds', () => {
    expect(retryAfterSeconds(refusal(429, '12'))).toBe(12)
    expect(retryAfterSeconds(refusal(429, 'soon'))).toBeUndefined()
    expect(retryAfterSeconds(refusal(503))).toBeUndefined()
    expect(waitBeforeNextTry(1, 12)).toBe(12_000)
    expect(waitBeforeNextTry(1, 600)).toBe(60_000)
    expect([1, 2, 3].map((attempt) => waitBeforeNextTry(attempt))).toEqual([1000, 2000, 4000])
  })
})

describe('sendWithRetries', () => {
  let waits: number[] = []
  const wait = async (ms: number) => {
    waits.push(ms)
  }

  it('sends again after a dropped connection and returns what the server took', async () => {
    waits = []
    let tries = 0
    const photo = await sendWithRetries(
      async () => {
        tries += 1
        if (tries === 1) throw new TypeError('Load failed')
        if (tries === 2) throw refusal(429, '3')
        return { id: 'p1' }
      },
      { wait },
    )
    expect(photo).toEqual({ id: 'p1' })
    expect(tries).toBe(3)
    expect(waits).toEqual([1000, 3000])
  })

  it('does not send again when the room is full', async () => {
    let tries = 0
    await expect(
      sendWithRetries(
        async () => {
          tries += 1
          throw refusal(413)
        },
        { wait },
      ),
    ).rejects.toMatchObject({ status: 413 })
    expect(tries).toBe(1)
  })

  it('gives up after its tries and throws the last failure', async () => {
    let tries = 0
    await expect(
      sendWithRetries(
        async () => {
          tries += 1
          throw refusal(503)
        },
        { wait },
      ),
    ).rejects.toMatchObject({ status: 503 })
    expect(tries).toBe(UPLOAD_ATTEMPTS)
  })
})

describe('quickUploadFor', () => {
  it('is off for everyone when the list is empty or unset', () => {
    expect(quickUploadFor('ann@example.com', '')).toBe(false)
    expect(quickUploadFor('ann@example.com', undefined)).toBe(false)
  })

  it('is on for the named accounts, whatever the case and spacing', () => {
    const list = ' Ann@Example.com, ,carol@example.com '
    expect(quickUploadFor('ann@example.com', list)).toBe(true)
    expect(quickUploadFor('CAROL@example.com', list)).toBe(true)
    expect(quickUploadFor('bob@example.com', list)).toBe(false)
    expect(quickUploadFor(null, list)).toBe(false)
  })

  it('is on for everyone with *', () => {
    expect(quickUploadFor('bob@example.com', 'ann@example.com, *')).toBe(true)
    expect(quickUploadFor(null, '*')).toBe(true)
  })
})
