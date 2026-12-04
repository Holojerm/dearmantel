// First-touch attribution: classification, and the fact that the cookie
// carrying it is written by the client and therefore hostile.
//
// The classification half is the kind of code that is silently wrong for
// months — nothing throws when every visitor gets filed under 'direct'. The
// cookie half is security-relevant: it flows into a database write on the code
// path that creates somebody's account.

import { getCookie, type H3Event } from 'nitro/h3'
import { describe, expect, it } from 'vitest'

import {
  ATTRIBUTION_COOKIE,
  attributionCookieCodec,
  nextAttributionCookie,
  parseAttribution,
  readAttributionCookie,
} from '../shared/utils/attribution'

const ORIGIN = 'https://example.com'

describe('parseAttribution', () => {
  it('prefers explicit UTM tags over the referrer', () => {
    const result = parseAttribution({
      url: `${ORIGIN}/?utm_source=newsletter&utm_medium=email&utm_campaign=launch`,
      referrer: 'https://news.ycombinator.com/item?id=1',
      origin: ORIGIN,
    })
    expect(result.source).toBe('newsletter')
    expect(result.medium).toBe('email')
    expect(result.campaign).toBe('launch')
  })

  it('recognises an ad click id with no utm_source', () => {
    const result = parseAttribution({ url: `${ORIGIN}/?gclid=abc123`, origin: ORIGIN })
    expect(result).toMatchObject({ source: 'google', medium: 'paid' })
  })

  it('classifies a search engine as organic, not a plain referral', () => {
    const result = parseAttribution({
      url: `${ORIGIN}/`,
      referrer: 'https://www.google.com/search?q=thing',
      origin: ORIGIN,
    })
    expect(result).toMatchObject({ source: 'google.com', medium: 'organic' })
  })

  it('separates answer engines from ordinary referrals', () => {
    const result = parseAttribution({
      url: `${ORIGIN}/`,
      referrer: 'https://chatgpt.com/c/abc',
      origin: ORIGIN,
    })
    expect(result).toMatchObject({ source: 'chatgpt.com', medium: 'ai' })
  })

  it('treats an unknown site as a referral and keeps the full URL', () => {
    const result = parseAttribution({
      url: `${ORIGIN}/`,
      referrer: 'https://news.ycombinator.com/item?id=1',
      origin: ORIGIN,
    })
    expect(result).toMatchObject({ source: 'news.ycombinator.com', medium: 'referral' })
    expect(result.referrer).toBe('https://news.ycombinator.com/item?id=1')
  })

  it('does not count an internal navigation as an arrival', () => {
    const result = parseAttribution({
      url: `${ORIGIN}/pricing`,
      referrer: `${ORIGIN}/`,
      origin: ORIGIN,
    })
    expect(result).toMatchObject({ source: 'direct', medium: 'none' })
    expect(result.referrer).toBeUndefined()
  })

  it('records a bare visit as direct rather than as nothing', () => {
    const result = parseAttribution({ url: `${ORIGIN}/`, referrer: '', origin: ORIGIN })
    expect(result).toMatchObject({ source: 'direct', medium: 'none' })
  })

  it('survives junk instead of throwing on the signup path', () => {
    expect(() =>
      parseAttribution({ url: 'not a url', referrer: 'also not', origin: ORIGIN }),
    ).not.toThrow()
    expect(parseAttribution({ url: 'not a url', origin: ORIGIN }).source).toBe('direct')
  })
})

describe('parseAttribution landing', () => {
  it('records the landing path on every branch, without the query string', () => {
    const urls = [
      `${ORIGIN}/pricing?utm_source=newsletter`,
      `${ORIGIN}/pricing?gclid=abc123`,
      `${ORIGIN}/pricing`,
    ]
    for (const url of urls) {
      expect(parseAttribution({ url, origin: ORIGIN }).landing).toBe('/pricing')
    }
    expect(
      parseAttribution({
        url: `${ORIGIN}/pricing`,
        referrer: 'https://news.ycombinator.com/',
        origin: ORIGIN,
      }).landing,
    ).toBe('/pricing')
  })
})

describe('nextAttributionCookie', () => {
  // The decision the client plugin makes on every landing. First touch owns the
  // channel.
  const LANDING = { source: 'newsletter', medium: 'email' }

  it('writes the whole first touch when there is no cookie', () => {
    expect(nextAttributionCookie(null, LANDING)).toEqual(LANDING)
  })

  it('leaves an ordinary return visit completely alone', () => {
    // Returning null rather than the existing value is what keeps the plugin
    // from rewriting the cookie — and therefore from extending its 90 days —
    // on every page view.
    const existing = { source: 'google.com', medium: 'organic' }
    expect(nextAttributionCookie(existing, { source: 'direct', medium: 'none' })).toBeNull()
  })
})

/** What the server's routes do: h3's getCookie on the request's Cookie header. */
function serverReads(wireValue: string) {
  const event = {
    req: new Request('https://example.test/', { headers: { cookie: `attr=${wireValue}` } }),
  } as unknown as H3Event
  return readAttributionCookie(getCookie(event, ATTRIBUTION_COOKIE))
}

/** Nuxt 4.5–4.7's default useCookie encoder, copied from nuxt/dist/app/composables/cookie.js. */
function nuxtDefaultEncode(val: string) {
  try {
    if (typeof JSON.parse(val) !== 'string') return encodeURIComponent(JSON.stringify(val))
  } catch {}
  return encodeURIComponent(val)
}

describe('attribution cookie round trip', () => {
  // A referrer with an escape in it proves the value is decoded exactly once.
  const touch = {
    source: 'newsletter',
    medium: 'email',
    campaign: 'launch',
    referrer: 'https://news.example/item?q=a%20b',
  }

  it('reads on the server what the plugin writes in the browser', () => {
    const wire = attributionCookieCodec.encode(JSON.stringify(touch))
    expect(serverReads(wire)).toMatchObject(touch)
    expect(readAttributionCookie(attributionCookieCodec.decode(wire))).toMatchObject(touch)
  })

  it('still reads a cookie written with the old double encoding', () => {
    const wire = nuxtDefaultEncode(JSON.stringify(touch))
    expect(serverReads(wire)).toMatchObject(touch)
    expect(readAttributionCookie(attributionCookieCodec.decode(wire))).toMatchObject(touch)
  })

  it('treats a malformed escape as no cookie rather than throwing', () => {
    expect(attributionCookieCodec.decode('%E0%A4%A')).toBeNull()
  })
})

describe('readAttributionCookie', () => {
  it('returns null for an absent or unparseable cookie', () => {
    expect(readAttributionCookie(undefined)).toBeNull()
    expect(readAttributionCookie('{{{')).toBeNull()
    expect(readAttributionCookie('"a string"')).toBeNull()
  })

  it('returns null when there is nothing to record', () => {
    expect(readAttributionCookie(JSON.stringify({}))).toBeNull()
  })

  it('drops an oversized field rather than storing it', () => {
    const parsed = readAttributionCookie(
      JSON.stringify({ source: 'x'.repeat(5000), medium: 'email' }),
    )
    // The whole object must not be rejected — the usable half survives.
    expect(parsed).toMatchObject({ medium: 'email' })
    expect(parsed?.source).toBeUndefined()
  })

  it('ignores unexpected properties instead of passing them through', () => {
    const parsed = readAttributionCookie(
      JSON.stringify({ source: 'newsletter', role: 'admin', userId: 'somebody-else' }),
    )
    expect(parsed).toEqual({
      source: 'newsletter',
      medium: undefined,
      campaign: undefined,
      referrer: undefined,
      landing: undefined,
    })
  })

  it('keeps a landing path only in the shape landingPath() writes', () => {
    const read = (landing: string) =>
      readAttributionCookie(JSON.stringify({ source: 'x', landing }))?.landing
    expect(read('/blog/rate-limits')).toBe('/blog/rate-limits')
    expect(read('/invite/:id')).toBe('/invite/:id')
    expect(read('/Blog')).toBeUndefined()
    expect(read('/search?q=someone@example.com')).toBeUndefined()
    expect(read('https://evil.example/')).toBeUndefined()
  })
})
