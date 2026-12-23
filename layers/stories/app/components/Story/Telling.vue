<script setup lang="ts">
// Telling something, from "Yes, record me" to "Give it to the family", the same
// at /tell and in the family's hands. Nobody hears anything before the last
// step, and until then it can be thrown away as if it had not been said.
import type { ToldView } from '../../../shared/utils/story-types'
import type { RecordedPart } from '../../composables/useStoryRecorder'
import { finishParts } from '../../utils/go-on'
import { aboutLong, today } from '../../utils/story-time'

const props = defineProps<{
  /** '/api/tell/answers', or the family's. */
  base: string
  /** With every new answer: the printed code, at /tell. */
  extra?: Record<string, string>
  question: { id: string; text: string } | null
  /** Who is telling, and who will hear it. */
  name: string
  family: string
  /** The member who holds the phone. Left out, they are by themself. */
  by?: string
  machine: boolean
  /** Something told before and never given: go on with that. */
  resume?: ToldView | null
}>()
const emit = defineEmits<{
  given: [answer: { id: string; parts: RecordedPart[] }]
  /** They said no, or threw it away. */
  left: []
  write: []
}>()

type Step = 'agree' | 'record' | 'look' | 'again' | 'wait'
const step = ref<Step>(props.resume ? 'wait' : 'agree')
const answerId = ref<string | null>(props.resume?.id ?? null)
const parts = ref<RecordedPart[]>([])
const next = ref(0)
const { busy, failure, run } = useInlineAction()

const url = computed(() => `${props.base}/${answerId.value}`)
const lasted = computed(() => parts.value.reduce((sum, part) => sum + part.seconds, 0))

/** Begun only when they are being listened to, so that a "no" leaves nothing behind. */
async function answer(): Promise<string> {
  if (!answerId.value) {
    const { id } = await $fetch<{ id: string }>(props.base, {
      method: 'POST',
      body: {
        ...props.extra,
        questionId: props.question?.id ?? null,
        toldOn: today(),
        agreed: true,
      },
    })
    answerId.value = id
  }
  return url.value
}

function finished(told: { parts: RecordedPart[]; next: number }) {
  parts.value = [...parts.value, ...told.parts]
  next.value = told.next
  step.value = 'look'
}

async function goOn(resume: ToldView) {
  step.value = 'wait'
  const done = await run(async () => {
    parts.value = await finishParts(`${props.base}/${resume.id}`, resume)
  }, 'That could not be fetched just now. Is this connected to the internet? Try again.')
  if (!done) return
  next.value = Math.max(-1, ...resume.parts.map((part) => part.position)) + 1
  step.value = 'look'
}
onMounted(() => {
  if (props.resume) void goOn(props.resume)
})

async function give() {
  const done = await run(
    () => $fetch(`${url.value}/give`, { method: 'POST' }),
    'It has not gone yet. Is this connected to the internet? Try again.',
  )
  if (done) emit('given', { id: answerId.value!, parts: parts.value })
}

async function throwAway(then: Step | null) {
  const id = answerId.value
  const done = !id || (await run(() => $fetch(`${props.base}/${id}`, { method: 'DELETE' })))
  if (!done) return
  answerId.value = null
  parts.value = []
  next.value = 0
  if (then) step.value = then
  else emit('left')
}
</script>

<template>
  <div class="ph-no-capture flex flex-col gap-8">
    <template v-if="step === 'agree'">
      <StoryScreen :title="by ? `${name}, ${by} would like to record you` : 'Before you start'">
        <p>
          Everyone in {{ family }} will be able to hear it. It is not encrypted, so we could hear it
          too.
        </p>
        <p v-if="machine">A machine at Cloudflare may write down what you say.</p>
        <p>
          You can stop at any time. {{ by ? 'Any of them' : 'You, or any of them,' }} can take it
          away again.
        </p>
        <p>Is anyone else in the room? Ask them too.</p>
        <p>
          If a small box asks about the microphone, press
          <strong class="text-highlighted">Allow</strong>.
        </p>
      </StoryScreen>
      <StoryBigButton icon="i-lucide-mic" @press="step = 'record'">Yes, record me</StoryBigButton>
      <StoryBigButton plain @press="emit('left')">No, thank you</StoryBigButton>
    </template>

    <StoryRecording
      v-else-if="step === 'record'"
      :question="question?.text ?? resume?.question ?? null"
      :answer="answer"
      :first="next"
      :before="lasted"
      @finished="finished"
      @write="emit('write')"
    />

    <template v-else-if="step === 'look' && !parts.length">
      <StoryScreen title="Nothing was recorded">
        <p>It may have stopped before you began.</p>
      </StoryScreen>
      <StoryBigButton icon="i-lucide-mic" @press="step = 'record'">Try again</StoryBigButton>
      <StoryBigButton plain :loading="busy" @press="throwAway(null)">Leave it</StoryBigButton>
    </template>

    <template v-else-if="step === 'look'">
      <StoryScreen :title="`You talked for ${aboutLong(lasted)}`">
        <p>
          Nobody has heard it yet. When you give it to the family, everyone in {{ family }} can.
        </p>
        <p v-if="failure" role="alert">{{ failure }}</p>
      </StoryScreen>
      <StoryBigButton icon="i-lucide-check" :loading="busy" @press="give">
        Give it to the family
      </StoryBigButton>
      <StoryPlayer big :parts="parts" :src="`${url}/parts`" />
      <StoryBigButton plain icon="i-lucide-mic" @press="step = 'record'">Say more</StoryBigButton>
      <StoryBigButton plain @press="step = 'again'">Do not keep this</StoryBigButton>
    </template>

    <template v-else-if="step === 'again'">
      <StoryScreen title="Throw away what you said?">
        <p>It goes at once, and nobody will have heard it.</p>
        <p v-if="failure" role="alert">{{ failure }}</p>
      </StoryScreen>
      <StoryBigButton @press="step = 'look'">No, keep it</StoryBigButton>
      <StoryBigButton plain :loading="busy" @press="throwAway('record')">
        Throw it away and say it again
      </StoryBigButton>
      <StoryBigButton plain :loading="busy" @press="throwAway(null)">
        Throw it away and stop
      </StoryBigButton>
    </template>

    <template v-else>
      <StoryScreen title="One moment">
        <p role="status">{{ failure ?? 'We are fetching what you said.' }}</p>
      </StoryScreen>
      <StoryBigButton v-if="failure && resume" :loading="busy" @press="goOn(resume)">
        Try again
      </StoryBigButton>
    </template>
  </div>
</template>
