<script setup lang="ts">
// The screen somebody looks at while they talk: what they were asked, a bar
// that moves with their voice for whoever cannot hear that it is listening, and
// two buttons. It begins at once: the press that brought them here was "Yes,
// record me".
import { useStoryRecorder, type RecordedPart } from '../../composables/useStoryRecorder'
import { aboutLong } from '../../utils/story-time'

const props = defineProps<{
  question: string | null
  answer: () => Promise<string>
  /** What they said before, when they go on. */
  first: number
  before: number
}>()
const emit = defineEmits<{
  finished: [told: { parts: RecordedPart[]; next: number }]
  /** They would rather write, or not at all. */
  write: []
}>()

const recorder = useStoryRecorder({
  answer: props.answer,
  first: props.first,
  before: props.before,
})
const { state, trouble, failure, level, quiet, offline, seconds, nearlyFull } = recorder
onMounted(recorder.record)
watch(state, (now) => {
  if (now === 'finished') {
    emit('finished', { parts: [...recorder.parts.value], next: recorder.next() })
  }
})

const minutes = computed(() => aboutLong(seconds.value))
const TROUBLES = {
  refused: {
    title: 'We are not allowed to listen yet',
    text: 'Look for a small picture of a microphone or a lock at the top of the screen, beside the address. Press it and choose Allow. If that is no use, one of the family can help.',
  },
  'no-microphone': {
    title: 'We cannot find a microphone',
    text: 'Another program may be using it. Close the others, then try again.',
  },
  cannot: {
    title: 'This one cannot record',
    text: 'It may be too old for it. Try another phone or tablet, or write it instead.',
  },
}
</script>

<template>
  <div class="flex flex-col gap-8">
    <template v-if="trouble">
      <StoryScreen :title="TROUBLES[trouble].title">
        <p>{{ TROUBLES[trouble].text }}</p>
      </StoryScreen>
      <StoryBigButton v-if="trouble !== 'cannot'" @press="recorder.record">
        Try again
      </StoryBigButton>
      <StoryBigButton plain @press="emit('write')">Write it instead</StoryBigButton>
    </template>

    <template v-else-if="state === 'idle' || state === 'asking'">
      <StoryScreen title="One moment">
        <p v-if="state === 'asking'">
          If a small box asks about the microphone, press
          <strong class="text-highlighted">Allow</strong>.
        </p>
        <p v-if="failure" role="alert">{{ failure }}</p>
      </StoryScreen>
      <StoryBigButton v-if="state === 'idle'" @press="recorder.record">Try again</StoryBigButton>
    </template>

    <template v-else-if="state === 'recording'">
      <StoryScreen :title="question ?? 'Tell us anything you like'">
        <p class="text-highlighted">We are listening.</p>
      </StoryScreen>
      <div
        aria-hidden="true"
        class="h-12 overflow-hidden rounded-sm border border-accented bg-elevated"
      >
        <div
          class="h-full origin-left bg-primary"
          :style="{ transform: `scaleX(${level.toFixed(3)})` }"
        />
      </div>
      <!-- One place for what changes, so that a screen reader says each once. -->
      <p role="status" class="min-h-16 text-2xl text-toned">
        <template v-if="quiet">
          We cannot hear you. Move closer, or speak up. We are still listening.
        </template>
        <template v-else-if="offline">
          The internet went away. Go on talking: what you say is kept, and sent when it is back.
        </template>
        <template v-else-if="nearlyFull">
          There are five minutes left. After that, give this to the family and start another.
        </template>
      </p>
      <StoryBigButton icon="i-lucide-check" @press="recorder.finish"
        >I have finished</StoryBigButton
      >
      <StoryBigButton plain icon="i-lucide-pause" @press="recorder.rest">
        Rest for a moment
      </StoryBigButton>
    </template>

    <template v-else-if="state === 'resting' || state === 'stopped'">
      <StoryScreen :title="state === 'resting' ? 'Take your time' : 'We stopped hearing you'">
        <p v-if="failure" role="alert">{{ failure }}</p>
        <p v-else>
          {{ state === 'resting' ? 'We are not listening now.' : '' }} You have talked for
          {{ minutes }}, and that is kept.
        </p>
      </StoryScreen>
      <StoryBigButton icon="i-lucide-mic" @press="recorder.record">Go on talking</StoryBigButton>
      <StoryBigButton plain @press="recorder.finish">I have finished</StoryBigButton>
    </template>

    <StoryScreen v-else title="Keeping what you said">
      <p role="status">
        {{
          offline
            ? 'The internet went away. Leave this open, and it goes on by itself.'
            : 'It takes a moment.'
        }}
      </p>
    </StoryScreen>
  </div>
</template>
