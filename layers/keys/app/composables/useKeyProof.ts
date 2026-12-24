// Saving a new recovery wrap takes more than the session: the account's
// password, or one of its passkeys, given now. Each of these is a
// `SaveRecoveryWrap` for `useKeys().replaceRecoveryCode`.

import { startAuthentication, startRegistration } from '@simplewebauthn/browser'

import { signInWithPasskey } from '#layers/credentials/app/utils/passkey-ceremony'

import type { SaveRecoveryWrap } from '../utils/key-recovery'

interface Kdf {
  salt: string
  iterations: number
}

export function useKeyProof() {
  return {
    withPassword:
      (password: string): SaveRecoveryWrap =>
      async (wrapped) => {
        const { kdf } = await $fetch<{ kdf: Kdf | null }>('/api/credentials/me')
        // The shape credentialsErrorMessage() reads off a failed $fetch.
        if (!kdf)
          throw Object.assign(new Error('no_password'), { data: { data: { code: 'no_password' } } })
        const { proof } = await deriveCredentials(password, kdf)
        await $fetch('/api/keys/wraps', {
          method: 'PUT',
          body: { kind: 'recovery', wrapped, proof },
        })
      },

    /** The wrap travels with the passkey's answer, so there is nothing to replay later. */
    withPasskey: (): SaveRecoveryWrap => async (wrapped) => {
      await signInWithPasskey(
        {
          post: <T>(url: string, body: Record<string, unknown>) =>
            ($fetch as (url: string, opts: object) => Promise<unknown>)(url, {
              method: 'POST',
              body: { ...body, wrapped },
            }) as Promise<T>,
          startRegistration,
          startAuthentication,
          rpId: window.location.hostname,
        },
        { endpoint: '/api/keys/recovery/passkey', prf: false },
      )
    },
  }
}
