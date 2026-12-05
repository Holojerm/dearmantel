import type { PostalAddress } from '../../shared/utils/print-types'

/** A postal address under its name, on one line. */
export const addressLines = (address: PostalAddress) =>
  [address.line1, address.line2, `${address.city}, ${address.state} ${address.zip}`]
    .filter(Boolean)
    .join(', ')
