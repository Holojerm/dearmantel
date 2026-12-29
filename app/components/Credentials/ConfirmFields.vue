<script setup lang="ts">
// Shadows the credentials layer's component to change one sentence. Someone whose
// passkey is gone is sent to a password reset, and here a reset opens no letters
// by itself: this browser's copy of the key does, and signing out deletes it. So
// it says to stay signed in and open the link here (layers/keys/README.md ›
// Account keys). Keep the rest the same as the layer's.

import type { SignInConfirmation } from '#layers/credentials/app/composables/useSignInConfirmation'

const { confirm } = defineProps<{ confirm: SignInConfirmation }>()

const pending = ref(false)
const failure = ref<string | null>(null)

async function mail() {
  pending.value = true
  failure.value = null
  try {
    await confirm.mail()
  } catch (error) {
    failure.value = credentialsErrorMessage(error)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <template v-if="confirm.way === 'password'">
      <UFormField
        label="Your password"
        name="confirmPassword"
        help="So that only you can add a way to sign in."
      >
        <UInput
          v-model="confirm.password"
          type="password"
          autocomplete="current-password"
          class="w-full"
        />
      </UFormField>
      <div v-if="confirm.canSwitch">
        <UButton color="neutral" variant="link" class="px-0" @click="confirm.preferPasskey = true">
          Use {{ confirm.device.method }} instead
        </UButton>
      </div>
    </template>

    <template v-else-if="confirm.way === 'passkey'">
      <p class="text-sm text-muted">
        First we'll ask for a passkey you already have, so that only you can add a way to sign in.
        <template v-if="!confirm.canSwitch">
          Can't use it here? Stay signed in,
          <ULink to="/auth/reset" class="text-primary underline underline-offset-2">
            set a password by email
          </ULink>
          and open the link in this browser, which holds the key to your letters.
        </template>
      </p>
      <div v-if="confirm.canSwitch">
        <UButton color="neutral" variant="link" class="px-0" @click="confirm.preferPasskey = false">
          Use your password instead
        </UButton>
      </div>
    </template>

    <p v-else-if="confirm.way === 'link'" class="text-sm text-muted">
      Thanks for opening the link. You can add your {{ confirm.method }} now.
    </p>

    <template v-else>
      <p class="text-sm text-muted" aria-live="polite">
        {{
          confirm.mailed
            ? 'Check your inbox. Open the link in this browser within 15 minutes. It works once.'
            : `Before you add a ${confirm.method}, we'll email you a link to confirm it's you.`
        }}
      </p>
      <UAlert
        v-if="confirm.devLink"
        color="neutral"
        variant="subtle"
        icon="i-lucide-flask-conical"
        title="Development: no mail provider is configured"
      >
        <template #description>
          <ULink :to="confirm.devLink" external class="text-primary underline underline-offset-2">
            Open the {{ confirm.method }} link
          </ULink>
        </template>
      </UAlert>
      <UAlert
        v-if="failure"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="failure"
      />
      <div>
        <UButton
          color="neutral"
          variant="outline"
          icon="i-lucide-mail"
          :loading="pending"
          @click="mail"
        >
          {{ confirm.mailed ? 'Send another link' : `Email me a link to add a ${confirm.method}` }}
        </UButton>
      </div>
    </template>
  </div>
</template>
