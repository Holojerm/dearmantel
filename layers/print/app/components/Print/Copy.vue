<script setup lang="ts">
// One household's copy between its proof and the post: where it stands, in a
// sentence, the proof to open, and a second try when a step failed.
import type { GazetteCopy } from '../../composables/usePrintRoom'

const props = defineProps<{
  copy: GazetteCopy
  /** Whose copy it is, as this page says it. */
  name: string
  /** The room's print routes, `/api/print/<family>`. */
  base: string
  /** Another step is under way. */
  disabled?: boolean
}>()
const emit = defineEmits<{ read: []; retry: [] }>()

const pages = computed(() => printCount(props.copy.proof?.pageCount ?? 0, 'page', 'pages'))
/** ", the last sheet a question for Rose": it is part of what they are asked to read. */
const asks = computed(() => {
  const names = props.copy.proof?.asks ?? []
  if (!names.length) return ''
  return names.length === 1
    ? `, the last sheet a question for ${names[0]}`
    : `, the last sheets questions for ${names.join(' and ')}`
})
const standing = computed(() => {
  const { step, proof, proofRead, failure } = props.copy
  if (step === 'proof') return 'Making the proof.'
  if (step === 'post') return 'On its way to the printer.'
  if (!proof) return 'Ready for its proof.'
  if (proofRead)
    return `Proof opened: ${pages.value}${asks.value}.${failure ? '' : ' It will be posted.'}`
  return `The proof is ready: ${pages.value}${asks.value}. Open it and read it through. It is not posted until you have.`
})
const again = computed(() => (props.copy.proof ? 'Post it again' : 'Make the proof again'))
</script>

<template>
  <li class="flex flex-col gap-2 py-3">
    <p class="text-default"><span class="text-highlighted">{{ name }}.</span> {{ standing }}</p>
    <UAlert
      v-if="copy.failure"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="`${name}: not ${copy.proof ? 'posted' : 'proofed'}`"
      :description="copy.failure"
    />
    <div v-if="copy.proof || copy.failure" class="flex flex-wrap items-center gap-3">
      <UButton
        v-if="copy.proof"
        :to="`${base}/orders/${copy.proof.orderId}/proof`"
        target="_blank"
        external
        variant="outline"
        color="neutral"
        icon="i-lucide-file-text"
        :aria-label="`Open the proof: ${name}`"
        @click="emit('read')"
        @auxclick="emit('read')"
      >
        Open the proof
      </UButton>
      <UButton
        v-if="copy.failure"
        variant="outline"
        color="neutral"
        :disabled="disabled"
        :aria-label="`${again}: ${name}`"
        @click="emit('retry')"
      >
        {{ again }}
      </UButton>
    </div>
  </li>
</template>
