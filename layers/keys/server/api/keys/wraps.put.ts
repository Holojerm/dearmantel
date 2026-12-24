// PUT /api/keys/wraps — add a wrap (a newly added passkey), or replace the one
// for the same secret (a changed password, a new recovery code). Replacing
// takes more than the session: `putKeyWrap` says what.

import { db } from '@nuxthub/db'

import { scryptProofHasher } from '#layers/credentials/server/utils/credentials-config'
import { CREDENTIALS_LIMITS } from '#layers/credentials/server/utils/credentials-limits'
import { verifyProofForUser } from '#layers/credentials/server/utils/credentials-password'
import { rateLimit } from '#server/utils/rate-limit'

import { mailWrapReplaced } from '../../utils/key-copy-mail'
import { putKeyWrap, putWrapSchema } from '../../utils/keys'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  await rateLimit(event, { name: 'keys-write', limit: 20, windowSeconds: 60, identifier: user.id })
  const { proof, ...wrap } = await readValidatedBody(event, putWrapSchema.parse)
  if (proof) {
    // The same budget as the unlock route: both answer whether a password is right.
    await rateLimit(event, { ...CREDENTIALS_LIMITS.unlock, identifier: user.id })
    const verdict = await verifyProofForUser(db, scryptProofHasher, user.id, proof)
    if (verdict !== 'ok') {
      throw createError({
        statusCode: verdict === 'wrong' ? 403 : 409,
        message: verdict === 'wrong' ? 'Wrong password' : 'This account has no password',
        data: { code: verdict === 'wrong' ? 'wrong_password' : 'no_password' },
      })
    }
  }
  const result = await putKeyWrap(db, user.id, wrap, { proven: Boolean(proof) })
  if (result === 'no-keys') throw createError({ statusCode: 404, message: 'No keys yet' })
  if (result === 'unknown-passkey') {
    throw createError({ statusCode: 400, message: 'Unknown passkey' })
  }
  if (result === 'needs-proof') {
    throw createError({
      statusCode: 403,
      message: 'Confirm it is you first',
      data: { code: 'proof_required' },
    })
  }
  if (result === 'replaced') await mailWrapReplaced(db, user.id, wrap.kind)
  return { ok: true }
})
