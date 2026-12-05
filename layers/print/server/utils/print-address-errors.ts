// Turns the printer's verdict on an address into what the form says.

import type { SavedAddress } from '../../shared/utils/print-types'
import type { SaveAddressResult } from './print-addresses'
import { PrintProviderError } from './print-provider'

const REFUSALS: Record<Exclude<SaveAddressResult['status'], 'saved'>, [number, string]> = {
  'missing-unit': [422, 'That building needs a flat or unit number. Add it on the second line.'],
  'unknown-unit': [422, 'The post office does not know that flat or unit number. Check it.'],
  undeliverable: [422, 'The post office does not deliver to that address. Check it and try again.'],
  'too-many': [409, 'That is as many households as one person can keep. Remove one first.'],
}

export async function refuseAddress(save: () => Promise<SaveAddressResult>): Promise<SavedAddress> {
  let result: SaveAddressResult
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
  if (result.status === 'saved') return result.address
  const [statusCode, message] = REFUSALS[result.status]
  throw createError({ statusCode, message })
}
