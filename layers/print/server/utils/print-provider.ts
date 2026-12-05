// A company that prints and posts. Everything the app asks of one goes
// through this, so a second printer (the one that will bind books) is a new
// file and not a change to the pages. Lob is the only one: lob.ts.

import type { PostalAddress, PrintMode } from '../../shared/utils/print-types'

export type AddressCheck =
  /** `address` is the post office's own spelling of it when the provider gives one. */
  | { status: 'deliverable'; address: PostalAddress }
  | { status: 'missing-unit' | 'unknown-unit' | 'undeliverable' }

export interface PrintJob {
  to: PostalAddress
  /** The return address printed on the envelope. */
  from: PostalAddress
  pdf: Uint8Array
  /** The same key twice makes one job, not two. */
  idempotencyKey: string
  /** Shown in the provider's dashboard. Names an issue, never a person. */
  description: string
}

export interface PrintJobState {
  id: string
  status: 'printing' | 'posted' | 'returned' | 'stopped'
  /** Until then the job can be stopped. Null when it no longer can. */
  stoppableUntil: Date | null
  /** 'YYYY-MM-DD', the provider's own estimate. */
  expectedOn: string | null
  postedAt: Date | null
}

export interface PrintProvider {
  name: string
  mode: Exclude<PrintMode, 'off'>
  verifyAddress(address: PostalAddress): Promise<AddressCheck>
  createOrder(job: PrintJob): Promise<PrintJobState>
  getOrder(id: string): Promise<PrintJobState>
  /** False when the printer has already started. */
  cancelOrder(id: string): Promise<boolean>
}

/** The provider said no, or could not be reached. `retry` when trying again may work. */
export class PrintProviderError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly retry: boolean,
  ) {
    super(message)
  }
}
