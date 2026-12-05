import { describe, expect, it } from 'vitest'

import { apiErrorReason } from '../app/utils/api-error-reason'

describe('apiErrorReason', () => {
  it('reads the reason a route put in its error data', () => {
    expect(apiErrorReason({ status: 409, data: { data: { reason: 'changed' } } })).toBe('changed')
  })

  it('is undefined when there is no reason, or it is not text', () => {
    expect(apiErrorReason(new Error('offline'))).toBeUndefined()
    expect(apiErrorReason({ data: { message: 'No' } })).toBeUndefined()
    expect(apiErrorReason({ data: { data: { reason: 4 } } })).toBeUndefined()
    expect(apiErrorReason(null)).toBeUndefined()
  })
})
