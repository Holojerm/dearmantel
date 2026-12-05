<script setup lang="ts">
// A keeper asking for a change to the whole mantel: closing it, or changing a
// key that may have got out while nobody has left. Like any custody change it
// needs more than half of the keepers, so with others it is a proposal they
// agree to on this page; a mantel's only keeper acts at once. What it does is
// said before the button (the default slot), because closing cannot be undone
// and a key change is then `LettersMantelRekey`, at the top of the page.
import type { MantelKind } from '../../shared/utils/mantel-format'

const props = defineProps<{
  kind: 'rekey' | 'close'
  mantel: { id: string; name: string; kind: MantelKind }
  keepers: number
}>()
/** `due`: a key change was carried, so the re-key is waiting at the top of the page. */
const emit = defineEmits<{ done: [due: boolean] }>()

const confirming = ref(false)
const { busy, failure, run } = useInlineAction()
const alone = computed(() => props.keepers <= 1)

const copy = computed(() => {
  const name = props.mantel.name
  return props.kind === 'rekey'
    ? {
        headingId: 'change-key-heading',
        heading: 'If the key got out',
        rule: alone.value
          ? 'You are its only keeper, so you can change it now.'
          : 'Changing it needs more than half of its keepers to agree. With two keepers, that is both. Then any one of you changes it, on this page.',
        color: 'neutral' as const,
        start: alone.value ? "Change the mantel's key" : "Propose changing the mantel's key",
        title: `Change ${name}'s key?`,
        description: alone.value
          ? 'The recovery code printed before stops working, and you are shown a new one once.'
          : 'It is changed once more than half of its keepers agree. The recovery code printed before then stops working.',
        keep: 'Keep the key',
        confirmColor: undefined,
        confirm: alone.value ? 'Go on to change it' : 'Propose changing it',
      }
    : {
        headingId: 'close-mantel-heading',
        heading: 'Close the mantel',
        rule: alone.value
          ? 'You are its only keeper, so it closes as soon as you confirm.'
          : 'Closing needs more than half of its keepers to agree. With two keepers, that is both.',
        color: 'error' as const,
        start: alone.value ? `Close ${name}'s mantel` : `Propose closing ${name}'s mantel`,
        title: `Close ${name}'s mantel?`,
        description: alone.value
          ? 'It closes now and cannot be opened again.'
          : 'It closes when more than half of its keepers agree, and cannot be opened again.',
        keep: 'Keep it open',
        confirmColor: 'error' as const,
        confirm: alone.value ? 'Close it' : 'Propose closing it',
      }
})

const propose = () =>
  run(async () => {
    const { rekeyDue } = await $fetch<{ rekeyDue: boolean }>('/api/mantels/proposals', {
      method: 'POST',
      body: { kind: props.kind, mantelId: props.mantel.id },
    })
    confirming.value = false
    emit('done', rekeyDue)
  })
</script>

<template>
  <section :aria-labelledby="copy.headingId" class="flex flex-col gap-3">
    <h2 :id="copy.headingId" class="text-xl text-highlighted">{{ copy.heading }}</h2>
    <p class="text-sm text-muted">
      <slot />
    </p>
    <p class="text-sm text-muted">
      {{ copy.rule }}
    </p>
    <FailureAlert :message="failure" />
    <UButton class="self-start" :color="copy.color" variant="outline" @click="confirming = true">
      {{ copy.start }}
    </UButton>
    <UModal v-model:open="confirming" :title="copy.title" :description="copy.description">
      <template #footer>
        <UButton variant="ghost" color="neutral" @click="confirming = false">{{
          copy.keep
        }}</UButton>
        <UButton :color="copy.confirmColor" :loading="busy" @click="propose">
          {{ copy.confirm }}
        </UButton>
      </template>
    </UModal>
  </section>
</template>
