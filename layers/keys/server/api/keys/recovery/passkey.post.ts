// POST /api/keys/recovery/passkey — replace the recovery code's wrap after one
// of the account's own passkeys has answered for it, through nuxt-auth-utils'
// WebAuthn handler (two calls: options, then the assertion). For an account
// with no password, or a person who would rather not type it.

import { db } from '@nuxthub/db'
import type { WebAuthnCredential } from '#auth-utils'
import { createError } from 'nuxt/server'
import { z } from 'zod'

import { requireCredentialsEnabled } from '#layers/credentials/server/utils/credentials-config'
import {
  findPasskey,
  listPasskeys,
  passkeyCeremonyFailed,
  storePasskeyChallenge,
  takePasskeyChallenge,
  touchPasskey,
} from '#layers/credentials/server/utils/credentials-passkeys'
import { rateLimit } from '#server/utils/rate-limit'
import { requestEvent } from '#server/utils/request-event'

import { WRAPPED_KEY_PATTERN } from '../../../../shared/utils/key-format'
import { mailWrapReplaced } from '../../../utils/key-copy-mail'
import { putKeyWrap } from '../../../utils/keys'

const bodySchema = z.object({ wrapped: z.string().regex(WRAPPED_KEY_PATTERN) })

const refuse = (code: string) =>
  createError({ status: 400, message: 'That passkey cannot be used', data: { code } })

const transportsOf = (passkey: { transports: string[] | null }) =>
  (passkey.transports ?? undefined) as WebAuthnCredential['transports']

/** Where onSuccess says the passkey answered. */
const PROVEN = 'keysPasskeyProven'

const confirm = defineWebAuthnAuthenticateEventHandler<WebAuthnCredential>({
  storeChallenge: (_event, challenge, attemptId) => storePasskeyChallenge(db, attemptId, challenge),
  async getChallenge(_event, attemptId) {
    const challenge = await takePasskeyChallenge(db, attemptId)
    if (!challenge) throw refuse('passkey_expired')
    return challenge
  },
  async getOptions(event) {
    const { user } = await requireUserSession(event)
    const passkeys = await listPasskeys(db, user.id)
    return {
      allowCredentials: passkeys.map((passkey) => ({
        id: passkey.id,
        transports: transportsOf(passkey),
      })),
    }
  },
  async getCredential(event, credentialId) {
    const { user } = await requireUserSession(event)
    const passkey = await findPasskey(db, credentialId)
    if (passkey?.userId !== user.id) throw refuse('passkey_unknown')
    return {
      id: passkey.id,
      publicKey: passkey.publicKey,
      counter: passkey.counter,
      backedUp: passkey.backedUp,
      transports: transportsOf(passkey),
    }
  },
  async onSuccess(event, { credential, authenticationInfo }) {
    await touchPasskey(db, credential.id, authenticationInfo.newCounter)
    event.context[PROVEN] = true
  },
  onError: passkeyCeremonyFailed,
})

export default defineEventHandler(async (event) => {
  requireCredentialsEnabled(event)
  const { user } = await requireUserSession(event)
  await rateLimit(event, { name: 'keys-write', limit: 20, windowSeconds: 60, identifier: user.id })
  const { wrapped } = await readValidatedBody(event, bodySchema.parse)
  const answer = await confirm(requestEvent(event))
  // The first call returns the request options; only the second stores anything.
  if (event.context[PROVEN] !== true) return answer

  const wrap = { kind: 'recovery' as const, credentialId: '', wrapped }
  const result = await putKeyWrap(db, user.id, wrap, { proven: true })
  if (result === 'no-keys') throw createError({ status: 404, message: 'No keys yet' })
  if (result === 'replaced') await mailWrapReplaced(db, user.id, 'recovery')
  return { user: { id: user.id } }
})
