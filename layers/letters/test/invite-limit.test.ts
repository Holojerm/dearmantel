import type { H3Event } from 'nitro/h3'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { FAMILY_MEMBERS_MAX, MAX_OPEN_INVITES } from '../shared/utils/invites'

let refusal: unknown = null
const spent: unknown[] = []

vi.mock('#server/utils/rate-limit', () => ({
  rateLimit: async (_event: unknown, opts: unknown) => {
    spent.push(opts)
    if (refusal) throw refusal
  },
}))

let limits: typeof import('../server/utils/invite-limit')
const event = {} as H3Event

beforeAll(async () => {
  vi.stubGlobal('createError', (input: { statusCode: number; message: string }) =>
    Object.assign(new Error(input.message), input),
  )
  limits = await import('../server/utils/invite-limit')
})

// Files share one worker's globals (vitest.config.ts › isolate).
afterAll(() => {
  vi.unstubAllGlobals()
})

beforeEach(() => {
  refusal = null
  spent.length = 0
})

describe('the invitation limit', () => {
  it('lets one person invite a whole family, and fill their waiting invitations, in an hour', () => {
    expect(limits.INVITE_LIMIT.windowSeconds).toBe(3600)
    expect(limits.INVITE_LIMIT.limit).toBeGreaterThanOrEqual(FAMILY_MEMBERS_MAX)
    expect(limits.INVITE_LIMIT.limit).toBeGreaterThanOrEqual(MAX_OPEN_INVITES)
  })

  it('counts per person', async () => {
    await limits.limitInvites(event, 'user-1')
    expect(spent).toEqual([{ ...limits.INVITE_LIMIT, identifier: 'user-1' }])
  })

  it('says what to do in words when the hour is spent, keeping the retry data', async () => {
    const data = { code: 'rate_limited', retryAfter: 120 }
    refusal = Object.assign(new Error('Too many requests'), { statusCode: 429, data })
    await expect(limits.limitInvites(event, 'user-1')).rejects.toMatchObject({
      statusCode: 429,
      message: limits.INVITE_LIMIT_MESSAGE,
      data,
    })
    expect(limits.INVITE_LIMIT_MESSAGE).not.toMatch(/too many requests|in \d+ minutes?/i)
  })

  it('passes any other failure through untouched', async () => {
    refusal = Object.assign(new Error('boom'), { statusCode: 500 })
    await expect(limits.limitInvites(event, 'user-1')).rejects.toBe(refusal)
  })
})
