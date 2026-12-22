<script setup lang="ts">
// What one person told, for them alone: to hear, to take back, or to give again.
import type { ToldView } from '../../../shared/utils/story-types'
import { yearDay } from '#layers/post/app/utils/dates'

const props = defineProps<{ answers: ToldView[]; /** Where the answers are. */ base: string }>()
const emit = defineEmits<{ changed: [] }>()
const { busy, failure, run } = useInlineAction()
const at = ref('')

async function change(id: string, back: boolean) {
  at.value = id
  const done = await run(() =>
    back
      ? $fetch(`${props.base}/${id}/back`, { method: 'POST' })
      : $fetch(`${props.base}/${id}`, { method: 'DELETE' }),
  )
  if (done) emit('changed')
}
</script>

<template>
  <ul class="ph-no-capture flex flex-col divide-y divide-default">
    <li v-for="one in answers" :key="one.id" class="flex flex-col items-start gap-3 py-5">
      <h3 class="text-lg text-highlighted">{{ one.question ?? 'Something else' }}</h3>
      <p class="text-sm text-muted">
        {{ yearDay(one.toldOn) }}.
        <template v-if="one.kind === 'typed'">You typed this.</template>
        <template v-else-if="one.kind === 'page'">You wrote this on paper.</template>
        <template v-if="one.state === 'away'">
          They cannot hear or read this now. It is gone for good 30 days after it was taken away.
        </template>
      </p>
      <StoryPlayer
        v-if="one.state === 'given' && one.parts.length"
        class="w-full"
        :parts="one.parts"
        :src="`${base}/${one.id}/parts`"
      />
      <UButton
        color="neutral"
        variant="outline"
        :loading="busy && at === one.id"
        @click="change(one.id, one.state === 'away')"
      >
        {{ one.state === 'away' ? 'Give it to them again' : 'Take it back' }}
      </UButton>
      <FailureAlert v-if="at === one.id" :message="failure" />
    </li>
  </ul>
</template>
