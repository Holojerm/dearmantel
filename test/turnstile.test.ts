// The Turnstile decision: when a challenge is required, when it is skipped,
// and what a rejected one looks like.
//
// decideTurnstile takes its verifier as an argument so this suite can drive
// every branch without a network call and without a Cloudflare account — the
// same reason layers/feedback/server/utils/feedback.ts takes its Drizzle client as one.
//
// What is deliberately NOT tested here: the HTTP shape of siteverify. That
// belongs to @nuxtjs/turnstile, and re-asserting it would only pin this repo to
// that module's current internals.

import { describe, expect, it, vi } from 'vitest'

import {
  decideTurnstile,
  resolveTurnstile,
  turnstileTokenSchema,
  type TurnstileVerifier,
} from '../server/utils/turnstile'

const SECRET = '0x4AAAAAAA-not-a-real-secret'
const TOKEN = '0.solved-challenge-token'

const passes: TurnstileVerifier = async () => ({ success: true })
const fails: TurnstileVerifier = async () => ({
  success: false,
  'error-codes': ['invalid-input-response'],
})

describe('decideTurnstile', () => {
  it('skips the check entirely when no secret key is configured', async () => {
    // The template ships this way, exactly like an unset Resend key. A fresh
    // clone has to be able to submit the feedback form.
    const verify = vi.fn(passes)

    const decision = await decideTurnstile({ secretKey: '', token: null, verify })

    expect(decision).toEqual({ ok: true, checked: false })
    expect(verify, 'siteverify was called with no secret to send').not.toHaveBeenCalled()
  })

  it('warns when the site key is set but the secret is not', async () => {
    // The one misconfiguration that must not pass quietly: the widget renders,
    // a human solves it, and nothing checks the answer. It still returns ok —
    // failing closed here would break the form for a fork mid-setup — but it
    // says so where a log aggregator can find it.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    const decision = await decideTurnstile({
      secretKey: undefined,
      siteKey: '1x00000000000000000000AA',
      token: TOKEN,
      verify: passes,
    })

    expect(decision).toEqual({ ok: true, checked: false })
    expect(warn).toHaveBeenCalledOnce()
    expect(warn.mock.calls[0]?.[0]).toContain('turnstile_half_configured')
    warn.mockRestore()
  })

  it('stays quiet when neither key is set', async () => {
    // An unconfigured template is not a misconfiguration, and warning on every
    // anonymous submission would train people to filter the channel that
    // carries the previous test's message.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    await decideTurnstile({ secretKey: '', siteKey: '', token: null, verify: passes })

    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('passes a solved challenge through, forwarding the token verbatim', async () => {
    const verify = vi.fn(passes)

    const decision = await decideTurnstile({ secretKey: SECRET, token: TOKEN, verify })

    expect(decision).toEqual({ ok: true, checked: true })
    expect(verify).toHaveBeenCalledWith(TOKEN, undefined)
  })

  it('rejects a missing token before spending a network round-trip', async () => {
    const verify = vi.fn(passes)

    for (const token of [undefined, null, '', 42, {}]) {
      const decision = await decideTurnstile({ secretKey: SECRET, token, verify })
      expect(decision, `token ${JSON.stringify(token)} should not be accepted`).toEqual({
        ok: false,
        code: 'turnstile_missing',
        errorCodes: ['missing-input-response'],
      })
    }

    expect(verify).not.toHaveBeenCalled()
  })

  it('rejects an oversized token rather than forwarding it', async () => {
    // Cloudflare caps the token at 2048 characters, so anything longer is not a
    // token — it is an unbounded string a stranger chose, on a public endpoint.
    const decision = await decideTurnstile({
      secretKey: SECRET,
      token: 'x'.repeat(2049),
      verify: passes,
    })

    expect(decision).toMatchObject({ ok: false, code: 'turnstile_missing' })
    expect(turnstileTokenSchema.safeParse('x'.repeat(2048)).success).toBe(true)
  })

  it('reports Cloudflare’s error codes when the challenge fails', async () => {
    // Surfaced so the 400 can be diagnosed from logs: `timeout-or-duplicate`
    // (a slow form fill, or a replayed token) reads very differently from
    // `invalid-input-secret` (someone pasted the wrong key).
    const decision = await decideTurnstile({ secretKey: SECRET, token: TOKEN, verify: fails })

    expect(decision).toEqual({
      ok: false,
      code: 'turnstile_failed',
      errorCodes: ['invalid-input-response'],
    })
  })

  it('lets a verifier error propagate instead of failing open', async () => {
    // The opposite of the rate limiters, on purpose. They fail open because
    // they are advisory; a bot check that failed open would hand an attacker a
    // bypass they can trigger on demand by making siteverify slow.
    const exploding: TurnstileVerifier = async () => {
      throw new Error('siteverify unreachable')
    }

    await expect(
      decideTurnstile({ secretKey: SECRET, token: TOKEN, verify: exploding }),
    ).rejects.toThrow('siteverify unreachable')
  })
})

// ── A broken siteverify is a refusal, not a 500 ─────────────────────────────
// decideTurnstile lets a verifier throw on purpose: failing OPEN on a network
// blip would hand an attacker a bypass they can trigger on demand by making
// siteverify slow. But "the throw propagates and the caller turns it into a
// 400" described something no caller did — it escaped requireTurnstile as a
// bare 500 with no `data.code`, so the form said "something went wrong", the
// client could not tell the user to retry, and every hiccup was an $exception.
//
// resolveTurnstile is the conversion, split out so it can be driven with a
// verifier that throws. requireTurnstile itself cannot be tested here — it
// reaches for useRuntimeConfig.

describe('resolveTurnstile', () => {
  const CONFIGURED = { secretKey: 'secret', token: 'a-token' }

  it('still fails CLOSED when the verifier throws', async () => {
    const outcome = await resolveTurnstile({
      ...CONFIGURED,
      verify: () => Promise.reject(new Error('siteverify unreachable')),
    })

    expect(outcome.ok).toBe(false)
  })

  it('reports it as turnstile_unavailable, distinct from a failed challenge', async () => {
    // Three codes, three sentences on the client. "Solve it again" and "our
    // check is down" are different instructions, and a user who retypes a form
    // that was never the problem is the cost of collapsing them.
    const broken = await resolveTurnstile({
      ...CONFIGURED,
      verify: () => Promise.reject(new Error('boom')),
    })
    const failed = await resolveTurnstile({
      ...CONFIGURED,
      verify: async () => ({ success: false, 'error-codes': ['invalid-input-response'] }),
    })

    expect(broken).toMatchObject({ ok: false, code: 'turnstile_unavailable' })
    expect(failed).toMatchObject({ ok: false, code: 'turnstile_failed' })
  })

  it('carries no error text into the outcome, only a marker', async () => {
    // The code reaches a client. Whatever siteverify's client threw is for the
    // log, not for a browser.
    const outcome = await resolveTurnstile({
      ...CONFIGURED,
      verify: () => Promise.reject(new Error('DNS lookup failed for 10.1.2.3')),
    })

    expect(JSON.stringify(outcome)).not.toContain('10.1.2.3')
  })

  it('passes an ordinary decision straight through, untouched', async () => {
    expect(
      await resolveTurnstile({ ...CONFIGURED, verify: async () => ({ success: true }) }),
    ).toEqual({ ok: true, checked: true })

    expect(
      await resolveTurnstile({
        secretKey: '',
        token: null,
        verify: async () => ({ success: true }),
      }),
    ).toEqual({ ok: true, checked: false })
  })
})
