// Lob (lob.com) prints the gazette as a colour letter: US Letter, both sides,
// folded into a window envelope and posted First Class. The key decides
// whether anything is printed: a `test_` key renders a proof and stops there.
// `fetch` is passed in so the tests can stand in for Lob.

import type { PostalAddress } from '../../shared/utils/print-types'
import {
  PrintProviderError,
  type AddressCheck,
  type PrintJobState,
  type PrintProvider,
} from './print-provider'

const API = 'https://api.lob.com/v1'

const LOB_TEST_LINES = new Set([
  'deliverable',
  'missing unit',
  'incorrect unit',
  'unnecessary unit',
  'undeliverable block match',
  'undeliverable no match',
])

interface LobLetter {
  id: string
  send_date?: string | null
  expected_delivery_date?: string | null
  deleted?: boolean
  tracking_events?: { name?: string; time?: string }[]
}

interface LobVerification {
  deliverability?: string
  primary_line?: string
  secondary_line?: string
  components?: { city?: string; state?: string; zip_code?: string; zip_code_plus_4?: string }
}

const lobAddress = (prefix: 'to' | 'from', address: PostalAddress): [string, string][] =>
  [
    ['name', address.name],
    ['address_line1', address.line1],
    ['address_line2', address.line2 ?? ''],
    ['address_city', address.city],
    ['address_state', address.state],
    ['address_zip', address.zip],
    ['address_country', 'US'],
  ]
    .filter(([, value]) => value)
    .map(([field, value]) => [`${prefix}[${field}]`, value!])

/** What a letter's record says about where it is. */
export function lobLetterState(letter: LobLetter, now: Date): PrintJobState {
  const events = letter.tracking_events ?? []
  const first = (name: string) => events.find((event) => event.name === name)?.time
  const returned = first('Returned to Sender')
  // "Mailed" is the post office taking it. A letter can show up further along
  // without that scan, so the first event of any kind counts as posted.
  const posted = first('Mailed') ?? events[0]?.time
  const sendAt = letter.send_date ? new Date(letter.send_date) : null
  return {
    id: letter.id,
    status: letter.deleted ? 'stopped' : returned ? 'returned' : posted ? 'posted' : 'printing',
    stoppableUntil: !letter.deleted && !posted && sendAt && sendAt > now ? sendAt : null,
    expectedOn: letter.expected_delivery_date ?? null,
    postedAt: posted ? new Date(posted) : null,
  }
}

export function lobProvider(
  key: string,
  fetcher: typeof fetch = fetch,
  clock: () => Date = () => new Date(),
): PrintProvider {
  const auth = `Basic ${btoa(`${key}:`)}`

  async function call<T>(path: string, init: RequestInit & { headers?: Record<string, string> }) {
    let response: Response
    try {
      response = await fetcher(`${API}${path}`, {
        ...init,
        headers: { ...init.headers, Authorization: auth },
      })
    } catch {
      throw new PrintProviderError('The printer could not be reached.', 'unreachable', true)
    }
    const body = (await response.json().catch(() => null)) as
      | (T & { error?: { message?: string; code?: string } })
      | null
    if (!response.ok || !body) {
      // Lob's message can quote the address back, so only its code is kept.
      throw new PrintProviderError(
        'The printer refused that.',
        body?.error?.code ?? `http_${response.status}`,
        response.status === 429 || response.status >= 500,
      )
    }
    return body as T
  }

  return {
    name: 'lob',
    mode: key.startsWith('live_') ? 'live' : 'test',

    async verifyAddress(address): Promise<AddressCheck> {
      // A test key checks no real address: it calls every one undeliverable
      // except Lob's own test words ("deliverable", "missing unit"), and
      // answers those with a made-up address. So a real address passes as
      // typed, and a test word gets its verdict and keeps what was typed.
      const test = key.startsWith('test_')
      if (test && !LOB_TEST_LINES.has(address.line1.toLowerCase())) {
        return { status: 'deliverable', address }
      }
      const result = await call<LobVerification>('/us_verifications?case=proper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          primary_line: address.line1,
          secondary_line: address.line2 ?? '',
          city: address.city,
          state: address.state,
          zip_code: address.zip,
        }),
      })
      if (result.deliverability === 'deliverable_missing_unit') return { status: 'missing-unit' }
      if (result.deliverability === 'deliverable_incorrect_unit') return { status: 'unknown-unit' }
      if (!result.deliverability?.startsWith('deliverable')) return { status: 'undeliverable' }
      const parts = result.components
      if (test || !result.primary_line || !parts?.city || !parts.state || !parts.zip_code) {
        return { status: 'deliverable', address }
      }
      return {
        status: 'deliverable',
        address: {
          name: address.name,
          line1: result.primary_line,
          // A flat number on a house that has none would make a second address of it.
          line2:
            result.deliverability === 'deliverable_unnecessary_unit'
              ? null
              : result.secondary_line || null,
          city: parts.city,
          state: parts.state,
          zip: parts.zip_code_plus_4
            ? `${parts.zip_code}-${parts.zip_code_plus_4}`
            : parts.zip_code,
        },
      }
    },

    async createOrder(job) {
      const form = new FormData()
      for (const [field, value] of [...lobAddress('to', job.to), ...lobAddress('from', job.from)]) {
        form.append(field, value)
      }
      form.append(
        'file',
        new Blob([new Uint8Array(job.pdf)], { type: 'application/pdf' }),
        'gazette.pdf',
      )
      form.append('color', 'true')
      form.append('double_sided', 'true')
      form.append('address_placement', 'top_first_page')
      form.append('mail_type', 'usps_first_class')
      // A person's own post to their own family: not marketing.
      form.append('use_type', 'operational')
      form.append('description', job.description)
      const letter = await call<LobLetter>('/letters', {
        method: 'POST',
        headers: { 'Idempotency-Key': job.idempotencyKey },
        body: form,
      })
      return lobLetterState(letter, clock())
    },

    async getOrder(id) {
      const letter = await call<LobLetter>(`/letters/${encodeURIComponent(id)}`, { method: 'GET' })
      return lobLetterState(letter, clock())
    },

    async cancelOrder(id) {
      try {
        await call<{ deleted?: boolean }>(`/letters/${encodeURIComponent(id)}`, {
          method: 'DELETE',
        })
        return true
      } catch (error) {
        // Too late: the printer has it. Anything else is a real failure.
        if (error instanceof PrintProviderError && !error.retry && error.code !== 'unreachable') {
          return false
        }
        throw error
      }
    },
  }
}
