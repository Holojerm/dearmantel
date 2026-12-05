/**
 * The machine-readable `reason` a server route put in `createError({ data })`,
 * for a caller that acts on it rather than showing it. Undefined when there is none.
 */
export function apiErrorReason(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined
  const reason = (error as { data?: { data?: { reason?: unknown } } }).data?.data?.reason
  return typeof reason === 'string' ? reason : undefined
}
