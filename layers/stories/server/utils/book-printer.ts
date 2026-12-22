// A company that prints and binds a book, a sibling of `PrintProvider`: that
// one folds letters into envelopes, this one makes a thing with a spine. The
// real one is a new file beside this when a company is chosen. Until then the
// only one is a sample: it holds the files to the printer's published rules,
// and contacts nobody.

import type { PostalAddress } from '#layers/print/shared/utils/print-types'

import { RPI_8X10, type BookSpec } from '../../shared/utils/book-spec'
import type { BookFiles, BookProblem } from '../../shared/utils/book-types'

export interface BookQuote {
  /** What the printer asks us for. Null when it has not said. Never shown to a family as a price. */
  cents: number | null
  /** 'YYYY-MM-DD', the printer's own estimate. */
  expectedOn: string | null
}

export interface BookOrder {
  files: BookFiles
  copies: number
  to: PostalAddress
  /** The same key twice makes one order, not two. */
  idempotencyKey: string
  /** Shown in the printer's dashboard. Names an edition, never a person. */
  description: string
}

export interface BookOrderState {
  id: string
  /** `kept`: taken by a printer in test mode, which prints nothing. */
  status: 'kept' | 'printing' | 'posted' | 'stopped'
  /** Until then the order can be stopped. Null when the printer gives no time. */
  stoppableUntil: Date | null
  /** 'YYYY-MM-DD', the printer's own estimate. */
  expectedOn: string | null
}

export interface BookPrinter {
  name: string
  mode: 'test' | 'live'
  spec: BookSpec
  quote(pages: number, copies: number): Promise<BookQuote>
  createOrder(order: BookOrder): Promise<BookOrderState>
  /** Null when this printer never had it. */
  getOrder(id: string): Promise<BookOrderState | null>
  /** False when the printer has already started, or never had it. */
  cancelOrder(id: string): Promise<boolean>
}

/** The files cannot be printed. `problems` are the ones that stop them. */
export class BookRefusedError extends Error {
  constructor(readonly problems: readonly BookProblem[]) {
    super(`the book cannot be printed: ${problems.map((problem) => problem.code).join(', ')}`)
  }
}

/** What keeps the files from being printed at all, warnings left out. */
export const bookStops = (files: BookFiles): BookProblem[] =>
  files.problems.filter((problem) => problem.level === 'stops')

/**
 * Prints nothing. What it holds lasts only as long as the process does: the
 * family's order is in our own table.
 */
function samplePrinter(spec: BookSpec): BookPrinter {
  const orders = new Map<string, BookOrderState>()
  return {
    name: 'sample',
    mode: 'test',
    spec,
    async quote() {
      return { cents: null, expectedOn: null }
    },
    async createOrder({ files, copies, idempotencyKey }) {
      const stops = bookStops(files)
      if (stops.length) throw new BookRefusedError(stops)
      if (!Number.isInteger(copies) || copies < 1) throw new RangeError('at least one copy')
      const id = `sample_${idempotencyKey}`
      const kept = orders.get(id)
      if (kept) return kept
      const order: BookOrderState = {
        id,
        status: 'kept',
        stoppableUntil: null,
        expectedOn: null,
      }
      orders.set(id, order)
      return order
    },
    async getOrder(id) {
      return orders.get(id) ?? null
    },
    async cancelOrder(id) {
      const order = orders.get(id)
      if (order?.status !== 'kept') return false
      orders.set(id, { ...order, status: 'stopped' })
      return true
    },
  }
}

export const sampleBookPrinter: BookPrinter = samplePrinter(RPI_8X10)
