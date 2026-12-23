// Nothing that was said is lost because a connection went.

import { describe, expect, it } from 'vitest'

import { createPieceSender } from '../app/utils/piece-sender'
import { barOf, HEARD_FROM, loudness } from '../app/utils/hearing'

const piece = (n: number) => new Blob([String(n)])
const status = (code: number) => Object.assign(new Error('no'), { statusCode: code })

function server(answers: (number | Error)[] = []) {
  const got: number[] = []
  return {
    got,
    put: async (index: number) => {
      const answer = answers.shift()
      if (answer instanceof Error) throw answer
      got.push(index)
      return answer ?? index + 1
    },
  }
}

describe('sending pieces', () => {
  it('sends them in order, one at a time, and says when each has arrived', async () => {
    const { got, put } = server()
    const arrived: number[] = []
    const sender = createPieceSender({ put, arrived: (index) => arrived.push(index) })
    for (const index of [0, 1, 2]) sender.add(index, piece(index))
    await sender.sent()
    expect([got, arrived]).toEqual([
      [0, 1, 2],
      [0, 1, 2],
    ])
  })

  it('waits out a lost connection, longer each time, and goes on where it was', async () => {
    const lost = new TypeError('Failed to fetch')
    const { got, put } = server([1, lost, lost, status(503), status(429)])
    const waits: number[] = []
    const said: boolean[] = []
    const sender = createPieceSender({
      put,
      wait: async (ms) => void waits.push(ms),
      waiting: (now) => said.push(now),
    })
    for (const index of [0, 1]) sender.add(index, piece(index))
    await sender.sent()
    expect(got).toEqual([0, 1])
    expect(waits).toEqual([1_000, 2_000, 4_000, 8_000])
    expect(said).toEqual([true, false])
  })

  it('skips what the server has already', async () => {
    const { got, put } = server([3])
    const arrived: number[] = []
    const sender = createPieceSender({ put, arrived: (index) => arrived.push(index) })
    for (const index of [0, 1, 2, 3]) sender.add(index, piece(index))
    await sender.sent()
    expect(got).toEqual([0, 3])
    expect(arrived.sort()).toEqual([0, 1, 2, 3])
  })

  it('stops at a no, and never goes on around a hole', async () => {
    const no = createPieceSender({ put: server([status(409)]).put })
    no.add(0, piece(0))
    await expect(no.sent()).rejects.toThrow('no')
    const hole = createPieceSender({ put: server([2]).put })
    hole.add(4, piece(4))
    await expect(hole.sent()).rejects.toThrow('A piece is missing.')
  })
})

describe('hearing', () => {
  it('tells a voice from a quiet room', () => {
    const quiet = new Uint8Array(512).fill(128)
    const voice = quiet.map((_, at) => 128 + Math.round(30 * Math.sin(at / 5)))
    expect(loudness(quiet)).toBe(0)
    expect(loudness(voice)).toBeGreaterThan(HEARD_FROM * 5)
    expect(barOf(loudness(voice))).toBeGreaterThan(0.6)
    expect(barOf(5)).toBe(1)
  })
})
