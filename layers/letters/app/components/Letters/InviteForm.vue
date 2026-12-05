<script setup lang="ts">
// Inviting someone by email, and the link to pass on once it is sent. The
// page lends its busy flag and runner, so its other buttons wait while this
// sends and a failure is said where the page says the others.
const props = defineProps<{
  /** What the invitation is to, sent beside the address: a mantel, its news, a family. */
  to: Record<string, string | boolean>
  label: string
  name: string
  help?: string
  submitLabel: string
  /** The quieter button, where inviting is not the section's main action. */
  outline?: boolean
  testId: string
  busy: boolean
  run: (work: () => Promise<unknown>) => Promise<boolean>
  reload: () => Promise<unknown>
  /** Leave the last link showing while the next invitation is sent. */
  keepLink?: boolean
}>()

const QUIET = { variant: 'outline', color: 'neutral' } as const

const email = ref('')
const link = ref<string | null>(null)

const invite = () =>
  props.run(async () => {
    if (!props.keepLink) link.value = null
    const sent = await $fetch<{ link: string }>('/api/letters/invites', {
      method: 'POST',
      body: { email: email.value, ...props.to },
    })
    link.value = sent.link
    email.value = ''
    await props.reload()
  })
</script>

<template>
  <form class="flex flex-col gap-3" @submit.prevent="invite">
    <UFormField :label="label" :name="name" :help="help">
      <UInput v-model="email" type="email" size="lg" class="w-full" autocomplete="off" />
    </UFormField>
    <UButton
      type="submit"
      v-bind="outline ? QUIET : {}"
      class="self-start"
      :loading="busy"
      :disabled="!email.trim()"
    >
      {{ submitLabel }}
    </UButton>
  </form>
  <p v-if="link" class="text-sm text-muted">
    Sent. You can also pass this link on yourself:
    <span class="break-all text-default" :data-testid="testId">{{ link }}</span>
  </p>
</template>
