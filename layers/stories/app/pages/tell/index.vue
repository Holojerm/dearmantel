<script setup lang="ts">
// Where the printed question leads somebody who has no account and may never
// have used this before. One thing on each screen, in type that can be read
// without glasses. Nothing times out. The code comes after the # of the square
// code, where no server sees it, or is typed.
import type { TellQuestion, TellView, ToldView } from '../../../shared/utils/story-types'
import { printStoryCode } from '../../../shared/utils/story-code'
import type { RecordedPart } from '../../composables/useStoryRecorder'
import { forgetOldPieces } from '../../utils/piece-store'

definePageMeta({ layout: 'tell' })
useSeo({
  title: 'Tell your family something',
  description: 'For the question printed in your family gazette.',
  noindex: true,
})

type Step =
  | 'code'
  | 'unfinished'
  | 'which'
  | 'question'
  | 'tell'
  | 'write'
  | 'thanks'
  | 'declined'
  | 'told'
  | 'taken'
const step = ref<Step>('code')
const code = ref('')
const view = ref<TellView | null>(null)
const question = ref<TellQuestion | null>(null)
const resume = ref<ToldView | null>(null)
const given = ref<{ id: string; parts: RecordedPart[] } | null>(null)
const { busy, failure, run } = useInlineAction()
const base = '/api/tell/answers'
const extra = computed(() => ({ code: code.value }))

/** The month in the square code, or none when the code was typed. */
let issue: string | null = null
const read = async () => {
  view.value = await $fetch<TellView>('/api/tell/open', {
    method: 'POST',
    body: { code: code.value, issue },
  })
}
async function open() {
  if (!code.value.trim()) {
    failure.value = 'Type the eight letters and numbers from the page.'
    return
  }
  const opened = await run(read, 'That did not work. Is this connected to the internet? Try again.')
  if (!opened || !view.value) return
  resume.value = view.value.unfinished[0] ?? null
  step.value = resume.value ? 'unfinished' : first()
}
const first = (): Step => {
  const questions = view.value?.questions ?? []
  question.value = questions[0] ?? null
  return questions.length > 1 ? 'which' : 'question'
}

/** "#K7QM2XPD.2027-03" */
function readAddress() {
  const [printed, month] = window.location.hash.slice(1).split('.')
  // Never in the middle of telling something.
  if (!printed || step.value === 'tell' || step.value === 'write') return
  code.value = printed
  issue = /^\d{4}-\d{2}$/.test(month ?? '') ? month! : null
  void open()
}
/** Told here with a code that has since been changed or stopped: still theirs to take back. */
const left = ref<ToldView[]>([])
const readLeft = async () => {
  left.value = await $fetch<ToldView[]>('/api/tell/told')
}
onMounted(() => {
  void forgetOldPieces()
  readAddress()
  void readLeft().catch(() => {})
  // Next month's code, held up while this page is still open from last month.
  window.addEventListener('hashchange', readAddress)
})
onBeforeUnmount(() => window.removeEventListener('hashchange', readAddress))

function choose(one: TellQuestion | null) {
  question.value = one
  step.value = 'question'
}
function start(next: 'tell' | 'write') {
  quiet()
  resume.value = null
  step.value = next
}
function thank(answer: { id: string; parts?: RecordedPart[] }) {
  given.value = { id: answer.id, parts: answer.parts ?? [] }
  step.value = 'thanks'
  // For "What you told us here before". It says nothing if it cannot.
  void read().catch(() => {})
}
async function decline(declined: boolean) {
  quiet()
  const done = await run(() =>
    $fetch('/api/tell/decline', {
      method: 'POST',
      body: { ...extra.value, questionId: question.value?.id, declined },
    }),
  )
  if (done) step.value = declined ? 'declined' : 'question'
}
const partsOf = (id: string) => view.value?.told.find((one) => one.id === id)?.parts ?? []
async function takeBack(id: string) {
  const done = await run(() => $fetch(`${base}/${id}`, { method: 'DELETE' }))
  if (!done) return
  given.value = { id, parts: given.value?.id === id ? given.value.parts : partsOf(id) }
  step.value = 'taken'
  void read().catch(() => {})
  void readLeft().catch(() => {})
}
async function giveAgain(id: string) {
  const done = await run(() => $fetch(`${base}/${id}/back`, { method: 'POST' }))
  if (done) thank({ id, parts: given.value?.parts })
}

// The question read aloud by the device itself. Nothing is sent anywhere.
const canSpeak = ref(false)
onMounted(() => (canSpeak.value = 'speechSynthesis' in window))
function speak() {
  quiet()
  const words = new SpeechSynthesisUtterance(
    [question.value?.text, question.value?.help].filter(Boolean).join(' '),
  )
  words.lang = 'en-US'
  words.rate = 0.85
  window.speechSynthesis.speak(words)
}
function quiet() {
  if (canSpeak.value) window.speechSynthesis.cancel()
}
onBeforeUnmount(quiet)

/** The letters as they are printed, in two fours, however they are typed. */
function tidy() {
  const letters = code.value.replace(/[^a-z0-9]/gi, '').toUpperCase()
  if (letters.length === 8) code.value = printStoryCode(letters)
}
</script>

<template>
  <!-- One key for each screen: a button on the next one is another button, and
       waits for a steady hand again. -->
  <div :key="step" class="ph-no-capture flex flex-col gap-8">
    <template v-if="step === 'code' || !view">
      <StoryScreen title="Type the code on your page">
        <p>It is eight letters and numbers, printed on the back of the question.</p>
      </StoryScreen>
      <form class="flex flex-col gap-8" @submit.prevent="open()">
        <UFormField label="The code" :ui="{ label: 'text-2xl' }">
          <UInput
            v-model="code"
            autocomplete="off"
            autocapitalize="characters"
            autocorrect="off"
            spellcheck="false"
            enterkeyhint="go"
            :maxlength="20"
            class="w-full"
            :ui="{ base: 'px-4 py-6 text-center font-mono text-3xl uppercase tracking-widest' }"
            @blur="tidy"
          />
        </UFormField>
        <p v-if="failure" role="alert" class="text-2xl text-toned">{{ failure }}</p>
        <UButton
          type="submit"
          block
          :loading="busy"
          class="min-h-24 text-2xl hover:bg-primary active:bg-primary"
        >
          Show me the question
        </UButton>
      </form>
      <p class="text-xl text-muted">
        We never ask for your name, a password or money. If the code will not work, tell the person
        who sent you the page.
      </p>
      <section v-if="left.length" class="flex flex-col gap-4 border-t border-default pt-6">
        <h2 class="text-2xl text-highlighted">What you told on this phone or tablet before</h2>
        <StoryTold :answers="left" base="/api/tell/answers" @changed="readLeft()" />
      </section>
    </template>

    <template v-else-if="step === 'unfinished' && resume">
      <StoryScreen
        :above="`${view.name}, this is from ${view.family}.`"
        title="You were telling us something"
      >
        <p v-if="resume.question">{{ resume.question }}</p>
        <p>What you had said is kept. Nobody has heard it yet.</p>
      </StoryScreen>
      <StoryBigButton @press="step = 'tell'">Go on with it</StoryBigButton>
      <StoryBigButton
        plain
        @press="
          () => {
            resume = null
            step = first()
          }
        "
      >
        Not now
      </StoryBigButton>
    </template>

    <template v-else-if="step === 'which'">
      <StoryScreen
        :above="`${view.name}, this is from ${view.family}.`"
        title="Which one is on your page?"
      />
      <StoryBigButton v-for="one in view.questions" :key="one.id" plain @press="choose(one)">
        {{ one.text }}
      </StoryBigButton>
    </template>

    <template v-else-if="step === 'question'">
      <StoryScreen
        :above="`${view.name}, this is from ${view.family}.`"
        :title="question?.text ?? 'Tell us anything you like'"
      >
        <p v-if="question?.help">{{ question.help }}</p>
        <p v-if="question?.askedBy">Asked by {{ question.askedBy }}</p>
        <p v-if="failure" role="alert">{{ failure }}</p>
      </StoryScreen>
      <StoryBigButton icon="i-lucide-mic" @press="start('tell')">Start talking</StoryBigButton>
      <StoryBigButton v-if="canSpeak && question" plain icon="i-lucide-volume-2" @press="speak">
        Read it to me
      </StoryBigButton>
      <StoryBigButton plain icon="i-lucide-pencil" @press="start('write')">
        Write it instead
      </StoryBigButton>
      <StoryBigButton v-if="question" plain @press="choose(null)">
        Tell you something else
      </StoryBigButton>
      <StoryBigButton v-if="question" plain :loading="busy" @press="decline(true)">
        Not this one
      </StoryBigButton>
      <StoryBigButton v-if="view.told.length" plain @press="step = 'told'">
        What you told us here before
      </StoryBigButton>
      <p class="text-xl text-muted">
        We never ask for a password or money.
        <ULink to="/privacy" external class="text-primary underline underline-offset-2">
          What happens to what you say
        </ULink>
      </p>
    </template>

    <StoryTelling
      v-else-if="step === 'tell'"
      :base="base"
      :extra="extra"
      :question="question"
      :name="view.name"
      :family="view.family"
      :machine="view.machine"
      :resume="resume"
      @given="thank"
      @left="step = 'question'"
      @write="start('write')"
    />

    <StoryWrite
      v-else-if="step === 'write'"
      :base="base"
      :extra="extra"
      :question="question"
      :family="view.family"
      @given="thank"
      @left="step = 'question'"
    />

    <template v-else-if="step === 'thanks' && given">
      <StoryScreen :title="`Thank you, ${view.name}`">
        <p>The family has it now. You can close this.</p>
        <p v-if="failure" role="alert">{{ failure }}</p>
      </StoryScreen>
      <StoryPlayer
        v-if="given.parts.length"
        big
        :parts="given.parts"
        :src="`${base}/${given.id}/parts`"
      />
      <StoryBigButton plain @press="choose(null)">Tell you something else</StoryBigButton>
      <StoryBigButton plain :loading="busy" @press="takeBack(given.id)">
        Take it back
      </StoryBigButton>
    </template>

    <template v-else-if="step === 'taken' && given">
      <StoryScreen title="You have taken it back">
        <p>The family cannot hear it, or see that it was there. It is gone for good in 30 days.</p>
        <p v-if="failure" role="alert">{{ failure }}</p>
      </StoryScreen>
      <StoryBigButton plain :loading="busy" @press="giveAgain(given.id)">
        Give it to them after all
      </StoryBigButton>
      <StoryBigButton plain @press="step = first()">Back to the question</StoryBigButton>
    </template>

    <template v-else-if="step === 'declined'">
      <StoryScreen title="Then we leave that one">
        <p>It will not be asked again. You do not have to say why.</p>
      </StoryScreen>
      <StoryBigButton plain @press="choose(null)">Tell you something else</StoryBigButton>
      <StoryBigButton plain :loading="busy" @press="decline(false)">
        I will answer it after all
      </StoryBigButton>
    </template>

    <template v-else-if="step === 'told'">
      <StoryScreen title="What you told us here">
        <p>From this phone or tablet, in the last 30 days.</p>
        <p v-if="failure" role="alert">{{ failure }}</p>
      </StoryScreen>
      <section
        v-for="one in view.told"
        :key="one.id"
        class="flex flex-col gap-4 border-t border-default pt-6"
      >
        <h2 class="text-2xl text-highlighted">{{ one.question ?? 'Something else' }}</h2>
        <template v-if="one.state === 'given'">
          <StoryPlayer
            v-if="one.parts.length"
            big
            :parts="one.parts"
            :src="`${base}/${one.id}/parts`"
          />
          <StoryBigButton plain :loading="busy" @press="takeBack(one.id)">
            Take it back
          </StoryBigButton>
        </template>
        <template v-else>
          <p class="text-2xl text-toned">You took this back.</p>
          <StoryBigButton
            plain
            :loading="busy"
            @press="((given = { id: one.id, parts: one.parts }), giveAgain(one.id))"
          >
            Give it to them after all
          </StoryBigButton>
        </template>
      </section>
      <StoryBigButton @press="step = first()">Back to the question</StoryBigButton>
    </template>
  </div>
</template>
