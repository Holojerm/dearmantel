// How many invitations one person may make in an hour, and what they are told
// when they reach it.
//
// Sized above a whole family: an organiser invites up to FAMILY_MEMBERS_MAX - 1
// people, usually in one sitting, plus a few addresses mistyped on the way (a
// refused invitation still counts). Ten an hour stopped a real organiser
// halfway. MAX_OPEN_INVITES already caps what is waiting at once; this cap is
// what stops withdrawing and inviting again from becoming a way to mail
// strangers. Every kind of invitation (a friend, a kept mantel, its news, a
// family) shares it.

import type { H3Event } from 'nitro/h3'

import { rateLimit } from '#server/utils/rate-limit'

import { FAMILY_MEMBERS_MAX, MAX_OPEN_INVITES } from '../../shared/utils/invites'

export const INVITE_LIMIT = {
  name: 'letters-invite',
  limit: 30,
  windowSeconds: 3600,
} as const

// Never a time: DESIGN.md › Voice has no relative times, and an hour is shown
// only where the post has one.
export const INVITE_LIMIT_MESSAGE = `One person can make ${INVITE_LIMIT.limit} invitations an hour. Wait a while, then invite the rest.`

if (INVITE_LIMIT.limit < Math.max(FAMILY_MEMBERS_MAX, MAX_OPEN_INVITES)) {
  throw new Error('INVITE_LIMIT must let one person fill a family in one sitting')
}

const isRateLimited = (error: unknown): error is { data?: unknown } =>
  typeof error === 'object' &&
  error !== null &&
  (error as { statusCode?: unknown }).statusCode === 429

/** Spends one invitation, or throws a 429 that says what to do in words. */
export async function limitInvites(event: H3Event, userId: string): Promise<void> {
  try {
    await rateLimit(event, { ...INVITE_LIMIT, identifier: userId })
  } catch (error) {
    if (!isRateLimited(error)) throw error
    // `data` (code and retryAfter) and the Retry-After header pass through.
    throw createError({ statusCode: 429, message: INVITE_LIMIT_MESSAGE, data: error.data })
  }
}
