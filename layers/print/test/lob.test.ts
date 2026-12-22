// The printer, with a stand-in for its API: what is asked of Lob, and what is
// made of its answers.

import { describe, expect, it } from 'vitest'

import { lobLetterState, lobProvider } from '../server/utils/lob'
import { PrintProviderError } from '../server/utils/print-provider'

const NOW = new Date('2026-12-05T16:00:00Z')
const home = {
  name: 'Rose Lee',
  line1: '2418 n burling st',
  line2: null,
  city: 'chicago',
  state: 'IL',
  zip: '60614',
}
const sender = { ...home, name: 'Ann Lee', line1: '185 Berry St', line2: 'Apt 4', zip: '94107' }

interface Call {
  url: string
  method: string
  headers: Record<string, string>
  body: unknown
}

function lob(key: string, answer: (call: Call) => [status: number, body: unknown]) {
  const calls: Call[] = []
  const fetcher = (async (url: string, init: RequestInit) => {
    const call = {
      url,
      method: init.method ?? 'GET',
      headers: init.headers as Record<string, string>,
      body: init.body,
    }
    calls.push(call)
    const [status, body] = answer(call)
    return new Response(JSON.stringify(body), { status })
  }) as unknown as typeof fetch
  return { provider: lobProvider(key, fetcher, () => NOW), calls }
}

describe('checking an address', () => {
  it('takes a real address as typed under a test key, without asking', async () => {
    const { provider, calls } = lob('test_abc', () => [500, {}])
    expect(provider.mode).toBe('test')
    expect(await provider.verifyAddress(home)).toEqual({ status: 'deliverable', address: home })
    expect(calls).toHaveLength(0)
  })

  it("gives Lob's test words their verdict under a test key", async () => {
    const verdicts = {
      'missing unit': ['deliverable_missing_unit', 'missing-unit'],
      'incorrect unit': ['deliverable_incorrect_unit', 'unknown-unit'],
      'undeliverable no match': ['undeliverable', 'undeliverable'],
    } as const
    for (const [line1, [deliverability, status]] of Object.entries(verdicts)) {
      const { provider } = lob('test_abc', () => [200, { deliverability }])
      expect(await provider.verifyAddress({ ...home, line1 })).toEqual({ status })
    }
    const typed = { ...home, line1: 'Deliverable' }
    const { provider } = lob('test_abc', () => [
      200,
      { deliverability: 'deliverable', primary_line: '1 Made Up St', components: {} },
    ])
    expect(await provider.verifyAddress(typed)).toEqual({ status: 'deliverable', address: typed })
  })

  it("keeps the post office's spelling of a deliverable address under a live key", async () => {
    const { provider, calls } = lob('live_abc', () => [
      200,
      {
        deliverability: 'deliverable',
        primary_line: '2418 N Burling St',
        secondary_line: '',
        components: { city: 'Chicago', state: 'IL', zip_code: '60614', zip_code_plus_4: '2603' },
      },
    ])
    expect(provider.mode).toBe('live')
    expect(await provider.verifyAddress(home)).toEqual({
      status: 'deliverable',
      address: { ...home, line1: '2418 N Burling St', city: 'Chicago', zip: '60614-2603' },
    })
    expect(calls[0]!.url).toBe('https://api.lob.com/v1/us_verifications?case=proper')
    expect(calls[0]!.headers.Authorization).toBe(`Basic ${btoa('live_abc:')}`)
  })
})

describe('a flat number on a house that has none', () => {
  it('is left out, or it would be a second address', async () => {
    const { provider } = lob('live_abc', () => [
      200,
      {
        deliverability: 'deliverable_unnecessary_unit',
        primary_line: '2418 N Burling St',
        secondary_line: 'Apt 2',
        components: { city: 'Chicago', state: 'IL', zip_code: '60614', zip_code_plus_4: '2603' },
      },
    ])
    expect(await provider.verifyAddress({ ...home, line2: 'Apt 2' })).toMatchObject({
      status: 'deliverable',
      address: { line2: null },
    })
  })
})

describe('posting a letter', () => {
  const job = {
    to: home,
    from: sender,
    pdf: new TextEncoder().encode('%PDF-1.4'),
    idempotencyKey: 'gazette-2026-11-abc-0',
    description: 'Gazette 2026-11',
  }

  it('sends the gazette as a colour, two-sided, First Class letter, once per key', async () => {
    const { provider, calls } = lob('test_abc', () => [
      200,
      {
        id: 'ltr_1',
        send_date: '2026-12-05T20:00:00Z',
        expected_delivery_date: '2026-12-14',
      },
    ])
    expect(await provider.createOrder(job)).toEqual({
      id: 'ltr_1',
      status: 'printing',
      stoppableUntil: new Date('2026-12-05T20:00:00Z'),
      expectedOn: '2026-12-14',
      postedAt: null,
    })
    const [call] = calls
    expect(call!.url).toBe('https://api.lob.com/v1/letters')
    expect(call!.headers['Idempotency-Key']).toBe('gazette-2026-11-abc-0')
    const form = call!.body as FormData
    expect(Object.fromEntries([...form].filter(([, value]) => typeof value === 'string'))).toEqual({
      'to[name]': 'Rose Lee',
      'to[address_line1]': '2418 n burling st',
      'to[address_city]': 'chicago',
      'to[address_state]': 'IL',
      'to[address_zip]': '60614',
      'to[address_country]': 'US',
      'from[name]': 'Ann Lee',
      'from[address_line1]': '185 Berry St',
      'from[address_line2]': 'Apt 4',
      'from[address_city]': 'chicago',
      'from[address_state]': 'IL',
      'from[address_zip]': '94107',
      'from[address_country]': 'US',
      color: 'true',
      double_sided: 'true',
      address_placement: 'top_first_page',
      mail_type: 'usps_first_class',
      use_type: 'operational',
      description: 'Gazette 2026-11',
    })
    expect((form.get('file') as File).type).toBe('application/pdf')
  })

  it("keeps Lob's code and never its message, which can quote the address", async () => {
    const { provider } = lob('test_abc', () => [
      422,
      { error: { message: '2418 n burling st is not valid', code: 'invalid_address' } },
    ])
    const error = await provider.createOrder(job).catch((caught) => caught)
    expect(error).toBeInstanceOf(PrintProviderError)
    expect(error.code).toBe('invalid_address')
    expect(error.retry).toBe(false)
    expect(error.message).not.toContain('burling')
  })

  it('says a busy or broken printer may be tried again', async () => {
    for (const status of [429, 503]) {
      const { provider } = lob('test_abc', () => [status, { error: {} }])
      const error = await provider.createOrder(job).catch((caught) => caught)
      expect(error.retry).toBe(true)
    }
    const unreachable = lobProvider('test_abc', (async () => {
      throw new Error('network')
    }) as unknown as typeof fetch)
    const error = await unreachable.createOrder(job).catch((caught) => caught)
    expect(error).toMatchObject({ code: 'unreachable', retry: true })
  })

  it('stops a letter in time, and says so when it is too late', async () => {
    const early = lob('test_abc', () => [200, { id: 'ltr_1', deleted: true }])
    expect(await early.provider.cancelOrder('ltr_1')).toBe(true)
    expect(early.calls[0]).toMatchObject({
      url: 'https://api.lob.com/v1/letters/ltr_1',
      method: 'DELETE',
    })
    const late = lob('test_abc', () => [422, { error: { code: 'failed_deletion' } }])
    expect(await late.provider.cancelOrder('ltr_1')).toBe(false)
    const broken = lob('test_abc', () => [500, {}])
    await expect(broken.provider.cancelOrder('ltr_1')).rejects.toBeInstanceOf(PrintProviderError)
  })
})

describe("reading a letter's record", () => {
  it('follows it from the printer to the post, and back', () => {
    const letter = { id: 'ltr_1', send_date: '2026-12-05T20:00:00Z' }
    expect(lobLetterState(letter, NOW).status).toBe('printing')
    expect(lobLetterState(letter, new Date('2026-12-06T00:00:00Z')).stoppableUntil).toBeNull()
    expect(lobLetterState({ ...letter, deleted: true }, NOW)).toMatchObject({
      status: 'stopped',
      stoppableUntil: null,
    })
    const mailed = {
      ...letter,
      tracking_events: [{ name: 'Mailed', time: '2026-12-07T15:00:00Z' }],
    }
    expect(lobLetterState(mailed, NOW)).toMatchObject({
      status: 'posted',
      postedAt: new Date('2026-12-07T15:00:00Z'),
      stoppableUntil: null,
    })
    const returned = {
      ...letter,
      tracking_events: [
        { name: 'In Transit', time: '2026-12-08T15:00:00Z' },
        { name: 'Returned to Sender', time: '2026-12-12T15:00:00Z' },
      ],
    }
    expect(lobLetterState(returned, NOW)).toMatchObject({
      status: 'returned',
      postedAt: new Date('2026-12-08T15:00:00Z'),
    })
  })
})
