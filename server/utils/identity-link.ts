// What is left of the template's "link another sign-in method": its cookie, so
// sign-out can still clear one. Dear Mantel has no provider sign-in, so nothing
// sets it any more; the signed intent and the callback that read it are gone.
//
// Scoped to /api/auth/ and SameSite=None, as the template set it, because a
// delete must name the same path and attributes to reach the cookie.

import type { H3Event } from 'nitro/h3'

export const IDENTITY_LINK_COOKIE = 'identity-link'
const COOKIE_PATH = '/api/auth/'

export function hasLinkIntentCookie(event: H3Event): boolean {
  return Boolean(getCookie(event, IDENTITY_LINK_COOKIE))
}

export function clearLinkIntentCookie(event: H3Event) {
  deleteCookie(event, IDENTITY_LINK_COOKIE, { path: COOKIE_PATH, secure: true, sameSite: 'none' })
}
