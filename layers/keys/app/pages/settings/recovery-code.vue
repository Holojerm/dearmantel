<script setup lang="ts">
// Replace the recovery code: for one that was lost, seen by someone else, or
// never written down. The person confirms it is them, with their password or a
// passkey: a session left open is not enough to retire the old code.
definePageMeta({ middleware: ['auth', 'keys'] })

const keys = useKeys()
const proof = useKeyProof()
const passkeys = usePasskeys()

const { data: me } = await useFetch<{ hasPassword: boolean }>('/api/credentials/me')
const { data: listed } = await useFetch<{ passkeys: unknown[] }>('/api/credentials/passkeys')
const hasPassword = computed(() => me.value?.hasPassword !== false)
const hasPasskey = computed(
  () => passkeys.isSupported.value && (listed.value?.passkeys.length ?? 0) > 0,
)

const password = ref('')
const pending = ref<'password' | 'passkey' | null>(null)
const failure = ref<string | null>(null)

async function replace(way: 'password' | 'passkey') {
  pending.value = way
  failure.value = null
  try {
    const save = way === 'password' ? proof.withPassword(password.value) : proof.withPasskey()
    if (await keys.replaceRecoveryCode(save)) password.value = ''
    else failure.value = 'Could not make a new code. Try again.'
  } catch (error) {
    failure.value = credentialsErrorMessage(error)
  } finally {
    pending.value = null
  }
}

async function confirmed() {
  keys.confirmRecoveryCode()
  await navigateTo('/account')
}

useSeo({
  title: 'Recovery code',
  description: 'Make a new recovery code for your letters.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-md flex-col gap-6 py-8 sm:py-12">
    <div>
      <h1 class="text-3xl text-highlighted">Recovery code</h1>
      <p class="mt-2 font-serif text-lg text-toned">
        Your recovery code opens your letters if you lose your password. Making a new one stops the
        old one working.
      </p>
    </div>

    <ClientOnly>
      <RecoveryCodeCard
        v-if="keys.recoveryCode.value"
        :code="keys.recoveryCode.value"
        @confirmed="confirmed"
      />
      <UCard v-else>
        <div class="flex flex-col gap-4">
          <FailureAlert :message="failure" />
          <form
            v-if="hasPassword"
            class="flex flex-col gap-4"
            @submit.prevent="replace('password')"
          >
            <UFormField label="Password" name="password">
              <UInput
                v-model="password"
                type="password"
                autocomplete="current-password"
                size="lg"
                class="w-full"
              />
              <template #help>
                Forgotten it? Stay signed in here,
                <ULink to="/auth/reset" class="underline underline-offset-2"
                  >reset it by email</ULink
                >
                and open the link in this browser, which holds the key to your letters.
              </template>
            </UFormField>
            <UButton
              type="submit"
              size="lg"
              block
              :loading="pending === 'password'"
              :disabled="!password"
            >
              Make a new recovery code
            </UButton>
          </form>
          <UButton
            v-if="hasPasskey"
            size="lg"
            block
            :color="hasPassword ? 'neutral' : 'primary'"
            :variant="hasPassword ? 'soft' : 'solid'"
            icon="i-lucide-fingerprint"
            :loading="pending === 'passkey'"
            @click="replace('passkey')"
          >
            {{
              hasPassword
                ? `Use ${passkeys.device.value.method} instead`
                : `Make a new code with ${passkeys.device.value.method}`
            }}
          </UButton>
          <p v-if="!hasPassword && !hasPasskey" class="text-sm text-muted">
            This browser cannot use your passkey.
            <ULink to="/settings/security" class="underline underline-offset-2"
              >Set a password</ULink
            >
            first, then come back.
          </p>
          <UButton to="/account" color="neutral" variant="ghost" block>Back to account</UButton>
        </div>
      </UCard>
    </ClientOnly>
  </div>
</template>
