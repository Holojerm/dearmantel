<script setup lang="ts">
// One answer among the others: the question, the recording, the page they
// wrote, and the first of their words. All of the words, and putting them
// right, are on its own page.
import type { StoryAnswerView } from '../../../shared/utils/story-types'
import { yearDay } from '#layers/post/app/utils/dates'
import { howTold } from '../../utils/story-words'

const props = defineProps<{ answer: StoryAnswerView; name: string; home: string; api: string }>()
const emit = defineEmits<{ changed: [] }>()
const { busy, failure, run } = useInlineAction()
const words = computed(() => props.answer.words?.sentences.map((one) => one.text).join(' ') ?? '')

async function putBack() {
  if (await run(() => $fetch(`${props.api}/${props.answer.id}/back`, { method: 'POST' }))) {
    emit('changed')
  }
}
</script>

<template>
  <article class="ph-no-capture flex flex-col gap-4 border-t border-default pt-6">
    <header class="flex flex-col gap-1">
      <h2 class="text-2xl text-highlighted">{{ answer.question ?? 'Something else' }}</h2>
      <p class="text-sm text-muted">
        {{ yearDay(answer.toldOn) }}. {{ howTold(answer, name) }}.
        <template v-if="answer.askedBy">Asked by {{ answer.askedBy }}.</template>
      </p>
    </header>

    <template v-if="answer.away">
      <p class="text-toned">
        Taken away by {{ answer.away.by ?? 'someone who has left' }}. It is gone for good on
        {{ yearDay(answer.away.until.slice(0, 10)) }}.
      </p>
      <FailureAlert :message="failure" />
      <UButton
        color="neutral"
        variant="outline"
        class="self-start"
        :loading="busy"
        @click="putBack"
      >
        Put it back
      </UButton>
    </template>

    <template v-else>
      <StoryPlayer
        v-if="answer.parts.length"
        :parts="answer.parts"
        :src="`${api}/${answer.id}/parts`"
      />
      <img
        v-if="answer.page"
        :src="`${api}/${answer.id}/page`"
        :alt="`The page ${name} wrote`"
        loading="lazy"
        class="max-h-96 w-full rounded-sm border border-default bg-elevated object-contain"
      />
      <p v-if="words" class="line-clamp-5 font-serif text-lg text-default">{{ words }}</p>
      <ULink
        :to="`${home}/${answer.id}`"
        class="self-start text-primary underline underline-offset-4"
      >
        {{ words ? 'All of it' : 'Write down the words' }}
        <span class="sr-only">: {{ answer.question ?? 'Something else' }}</span>
      </ULink>
    </template>
  </article>
</template>
