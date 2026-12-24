// Replacing a stored copy of a key, through the routes: what each asks for
// beyond the session, who is mailed, and that a failed mail fails nothing.

import { env } from 'cloudflare:test'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/d1'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import * as schema from '~~/server/db/schema'
import {
  hashNewPassword,
  passwordUpsert,
} from '#layers/credentials/server/utils/credentials-password'
import { storePasskeyChallenge } from '#layers/credentials/server/utils/credentials-passkeys'
import { fakeHasher, KDF, proofOf } from '#layers/credentials/test/lib/fixtures'

import { generateAccountKeys, wrapPrivateKey } from '../app/utils/key-crypto'
import { mailMantelCodeReplaced } from '../server/utils/key-copy-mail'
import { createAccountKeys, getAccountKeys } from '../server/utils/keys'

const db = drizzle(env.DB, { schema })
const { users, userKeys, keyWraps, credentialPasskeys, credentialPasswords } = schema
const { mantels, mantelKeepers } = schema
const hasher = fakeHasher()

const { sendEmail, limits } = vi.hoisted(() => ({
  sendEmail: vi.fn(async (_mail: { to: string; subject: string; text: string }) => ({
    sent: true,
  })),
  limits: [] as string[],
}))
vi.mock('@nuxthub/db', async () => {
  const { drizzle } = await import('drizzle-orm/d1')
  const tables = await import('~~/server/db/schema')
  return { db: drizzle(env.DB, { schema: tables }) }
})
vi.mock('#server/utils/email', () => ({ sendEmail }))
vi.mock('#server/utils/email-templates', async (importActual) => ({
  ...(await importActual<object>()),
  emailBranding: () => ({ appName: 'Dear Mantel', appUrl: 'https://dearmantel.test' }),
}))
vi.mock('#server/utils/rate-limit', () => ({
  rateLimit: async (_event: unknown, limit: { name: string }) => void limits.push(limit.name),
}))

interface FakeEvent {
  body: Record<string, unknown>
  context: Record<string, unknown>
}
type Handler = (event: FakeEvent) => Promise<unknown>
let put: Handler
let passkey: Handler

beforeAll(async () => {
  vi.stubGlobal('defineEventHandler', (fn: Handler) => fn)
  vi.stubGlobal('readValidatedBody', async (event: FakeEvent, parse: (v: unknown) => unknown) =>
    parse(event.body),
  )
  vi.stubGlobal('createError', (input: { statusCode: number }) =>
    Object.assign(new Error(String(input.statusCode)), input),
  )
  vi.stubGlobal('requireUserSession', async () => ({ user: { id: 'ann' } }))
  vi.stubGlobal('useRuntimeConfig', () => ({ public: { credentials: { enabled: true } } }))
  vi.stubGlobal('hashPassword', hasher.hash)
  vi.stubGlobal('verifyPassword', hasher.verify)
  // nuxt-auth-utils' handler without its cryptography: a "signature" is good
  // when it repeats the challenge. The ceremony itself is passkey-origins.test.ts.
  vi.stubGlobal(
    'defineWebAuthnAuthenticateEventHandler',
    (on: Record<string, (...args: unknown[]) => Promise<never>>) => async (event: FakeEvent) => {
      const { verify, attemptId, response } = event.body as {
        verify: boolean
        attemptId: string
        response: { id: string; signed: string }
      }
      if (!verify) return { requestOptions: await on.getOptions!(event), attemptId: 'a' }
      const challenge = await on.getChallenge!(event, attemptId)
      const credential = await on.getCredential!(event, response.id)
      if (response.signed !== challenge) throw new Error('Not verified')
      await on.onSuccess!(event, { credential, authenticationInfo: { newCounter: 1 } })
      return { verified: true }
    },
  )
  put = (await import('../server/api/keys/wraps.put')).default as unknown as Handler
  passkey = (await import('../server/api/keys/recovery/passkey.post')).default as unknown as Handler
})

async function wrapsFor(userId: string) {
  const { publicKey, privateKey } = await generateAccountKeys()
  const wrap = (kind: 'password' | 'recovery') =>
    wrapPrivateKey(new Uint8Array(32).fill(7), { userId, kind }, privateKey)
  return {
    publicKey,
    passwordWrap: await wrap('password'),
    recoveryWrap: await wrap('recovery'),
  }
}

let other: string
beforeEach(async () => {
  for (const table of [
    mantelKeepers,
    mantels,
    keyWraps,
    userKeys,
    credentialPasskeys,
    credentialPasswords,
    users,
  ]) {
    await db.delete(table)
  }
  for (const id of ['ann', 'bob', 'cat']) {
    await db.insert(users).values({ id, email: `${id}@example.com`, name: id })
  }
  await passwordUpsert(db, 'ann', await hashNewPassword(hasher, { ...KDF, proof: proofOf('p') }))
  for (const [id, userId] of [
    ['ann-key', 'ann'],
    ['bob-key', 'bob'],
  ] as const) {
    await db.insert(credentialPasskeys).values({ id, userId, publicKey: 'pk', name: 'Phone' })
  }
  await createAccountKeys(db, 'ann', await wrapsFor('ann'))
  // The password was set before the keys were made, as at sign-up.
  await db
    .update(credentialPasswords)
    .set({ updatedAt: new Date(Date.now() - 60_000) })
    .where(eq(credentialPasswords.userId, 'ann'))
  other = (await wrapsFor('ann')).recoveryWrap
  sendEmail.mockReset().mockResolvedValue({ sent: true })
  limits.length = 0
})

const stored = async (kind: string) =>
  (await getAccountKeys(db, 'ann'))!.wraps.find((wrap) => wrap.kind === kind)!.wrapped
const event = (body: Record<string, unknown>): FakeEvent => ({ body, context: {} })

describe('PUT /api/keys/wraps', () => {
  it.each(['password', 'recovery'])('keeps the %s wrap when only signed in', async (kind) => {
    const before = await stored(kind)

    await expect(put(event({ kind, wrapped: other }))).rejects.toMatchObject({
      statusCode: 403,
      data: { code: 'proof_required' },
    })

    expect(await stored(kind)).toBe(before)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('refuses a wrong password, on the budget the unlock route spends', async () => {
    const before = await stored('recovery')

    await expect(
      put(event({ kind: 'recovery', wrapped: other, proof: proofOf('x') })),
    ).rejects.toMatchObject({ statusCode: 403, data: { code: 'wrong_password' } })

    expect(limits).toContain('credentials-unlock')
    expect(await stored('recovery')).toBe(before)
  })

  it('replaces the recovery wrap with the password, and mails the owner', async () => {
    await put(event({ kind: 'recovery', wrapped: other, proof: proofOf('p') }))

    expect(await stored('recovery')).toBe(other)
    expect(sendEmail).toHaveBeenCalledTimes(1)
    expect(sendEmail.mock.calls[0]![0]).toMatchObject({
      to: 'ann@example.com',
      subject: 'Your recovery code was changed',
      text: expect.stringContaining('https://dearmantel.test/settings/security'),
    })
  })

  it('saves the wrap of a changed password with no proof of its own, and mails the owner', async () => {
    await db
      .update(keyWraps)
      .set({ updatedAt: new Date(Date.now() - 120_000) })
      .where(eq(keyWraps.userId, 'ann'))

    await put(event({ kind: 'password', wrapped: other }))

    expect(await stored('password')).toBe(other)
    expect(sendEmail.mock.calls[0]![0].subject).toBe('Your password was changed')
    // It is current again, so the next one takes a proof.
    await expect(put(event({ kind: 'password', wrapped: other }))).rejects.toMatchObject({
      data: { code: 'proof_required' },
    })
  })

  it('adds a wrap that was missing, after a reset by email, without a mail', async () => {
    await db.delete(keyWraps).where(eq(keyWraps.kind, 'password'))

    await put(event({ kind: 'password', wrapped: other }))

    expect(await stored('password')).toBe(other)
    expect(sendEmail).not.toHaveBeenCalled()
  })

  it('answers as usual when the mail fails', async () => {
    sendEmail.mockRejectedValue(new Error('down'))

    expect(await put(event({ kind: 'recovery', wrapped: other, proof: proofOf('p') }))).toEqual({
      ok: true,
    })
    expect(await stored('recovery')).toBe(other)
  })
})

describe('POST /api/keys/recovery/passkey', () => {
  const answer = async (id: string, signed = 'challenge') => {
    await storePasskeyChallenge(db, 'attempt', 'challenge')
    return passkey(
      event({ verify: true, attemptId: 'attempt', response: { id, signed }, wrapped: other }),
    )
  }

  it("asks for one of the account's own passkeys and stores nothing yet", async () => {
    const before = await stored('recovery')

    expect(await passkey(event({ verify: false, wrapped: other }))).toMatchObject({
      requestOptions: { allowCredentials: [{ id: 'ann-key' }] },
    })
    expect(await stored('recovery')).toBe(before)
  })

  it('replaces the recovery wrap once that passkey answers, and mails the owner', async () => {
    expect(await answer('ann-key')).toEqual({ user: { id: 'ann' } })

    expect(await stored('recovery')).toBe(other)
    expect(sendEmail.mock.calls[0]![0].subject).toBe('Your recovery code was changed')
  })

  it("refuses another account's passkey, a bad answer and a used challenge", async () => {
    const before = await stored('recovery')

    await expect(answer('bob-key')).rejects.toThrow()
    await expect(answer('ann-key', 'forged')).rejects.toThrow()
    await expect(
      passkey(
        event({
          verify: true,
          attemptId: 'attempt',
          response: { id: 'ann-key', signed: 'challenge' },
          wrapped: other,
        }),
      ),
    ).rejects.toThrow()

    expect(await stored('recovery')).toBe(before)
    expect(sendEmail).not.toHaveBeenCalled()
  })
})

describe("a mantel's replaced recovery code", () => {
  beforeEach(async () => {
    await db.insert(mantels).values({ id: 'leo', kind: 'child', name: 'Leo', publicKey: 'pk' })
    await db.insert(mantelKeepers).values([
      { mantelId: 'leo', userId: 'ann', role: 'guardian' },
      { mantelId: 'leo', userId: 'bob', role: 'guardian' },
      { mantelId: 'leo', userId: 'cat', role: 'guardian', leftAt: new Date() },
    ])
  })

  it('is mailed to everyone who keeps it now', async () => {
    await mailMantelCodeReplaced(db, 'leo')

    expect(sendEmail.mock.calls.map(([mail]) => mail.to).sort()).toEqual([
      'ann@example.com',
      'bob@example.com',
    ])
    expect(sendEmail.mock.calls[0]![0].text).toContain('https://dearmantel.test/mantels/leo')
  })

  it('stays replaced when the mail fails', async () => {
    sendEmail.mockRejectedValue(new Error('down'))

    await expect(mailMantelCodeReplaced(db, 'leo')).resolves.toBeUndefined()
  })
})
