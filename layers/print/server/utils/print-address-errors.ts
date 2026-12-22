// Turns the printer's verdict on an address into what the form says.

import type { AddressRefusal } from './print-addresses'
import { PrintProviderError } from './print-provider'

const REFUSALS: Record<AddressRefusal['status'], [number, string]> = {
  refused: [409, 'We cannot post to that address.'],
  'has-one': [409, 'They have an address on file already. You cannot change it.'],
  'missing-unit': [422, 'That building needs a flat or unit number. Add it on the second line.'],
  'unknown-unit': [422, 'The post office does not know that flat or unit number. Check it.'],
  undeliverable: [422, 'The post office does not deliver to that address. Check it and try again.'],
}

export async function refuseAddress<T extends { status: 'saved' }>(
  save: () => Promise<T | AddressRefusal>,
): Promise<T> {
  let result: T | AddressRefusal
  try {
    result = await save()
  } catch (error) {
    if (!(error instanceof PrintProviderError)) throw error
    console.error(JSON.stringify({ kind: 'print_verify_failed', code: error.code }))
    throw createError({
      statusCode: 502,
      message: 'The address could not be checked just now. Try again.',
    })
  }
  if (result.status === 'saved') return result as T
  const [statusCode, message] = REFUSALS[(result as AddressRefusal).status]
  throw createError({ statusCode, message })
}
