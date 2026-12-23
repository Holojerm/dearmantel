<script setup lang="ts">
// What somebody said, in writing, beside the recording of it. To read, each
// sentence can be pressed to hear it from there. To put right, it is one page
// of text. Nothing here helps with the writing: what is typed is what is kept,
// and what was there before is kept too.
import { textAsWords, wordsAsText } from '../../../shared/utils/story-sentences'
import type { StoryAnswerView, StorySentence } from '../../../shared/utils/story-types'

const props = defineProps<{
  answer: StoryAnswerView
  name: string
  /** They are reading this themself: their word is the last one. */
  mine: boolean
  /** Where this answer is. */
  api: string
  machine: boolean
  closed: boolean
}>()
const emit = defineEmits<{ changed: [] }>()
const { busy, failure, run } = useInlineAction()

const player = useTemplateRef<{
  playFrom: (part: number, seconds: number) => Promise<void>
}>('player')
const place = ref<{ part: number; seconds: number } | null>(null)
const sentences = computed<StorySentence[]>(() => props.answer.words?.sentences ?? [])
const paragraphs = computed(() => {
  const all: { one: StorySentence; index: number }[][] = []
  for (const [index, one] of sentences.value.entries()) {
    if (one.para || !all.length) all.push([])
    all.at(-1)!.push({ one, index })
  }
  return all
})
/** The sentence being heard: the last that began before now. */
const heard = computed(() => {
  const now = place.value
  if (!now) return -1
  return sentences.value.findLastIndex(
    ({ at }) =>
      at !== null && (at.part < now.part || (at.part === now.part && at.seconds <= now.seconds)),
  )
})

const editing = ref(false)
const text = ref('')
const listened = ref(false)
const mayLeave = useUnsaved(() => editing.value && text.value !== wordsAsText(sentences.value))
const leave = () => {
  if (mayLeave()) editing.value = false
}
function edit() {
  text.value = wordsAsText(sentences.value)
  listened.value = false
  failure.value = null
  editing.value = true
}
async function save() {
  const words = textAsWords(text.value, sentences.value)
  if (!words.length) {
    failure.value = 'There is nothing written yet.'
    return
  }
  const saved = await run(
    () =>
      $fetch(`${props.api}/words`, {
        method: 'POST',
        body: {
          base: props.answer.words?.version ?? 0,
          sentences: words.map(({ text: line, at, para }) => ({
            text: line,
            at,
            ...(para ? { para } : {}),
          })),
          checked: listened.value,
        },
      }),
    'That was not saved. It is still here. Try again.',
  )
  if (!saved) return
  editing.value = false
  emit('changed')
}
const check = async () => {
  const body = { base: props.answer.words?.version, checked: true }
  if (await run(() => $fetch(`${props.api}/words`, { method: 'POST', body }))) emit('changed')
}
const askMachine = async () => {
  if (await run(() => $fetch(`${props.api}/hear`, { method: 'POST', timeout: 120_000 }))) {
    emit('changed')
  }
}
const source = computed(() => {
  const words = props.answer.words
  if (!words) return null
  if (words.source === 'machine') {
    return 'A machine wrote this down from the recording. It leaves out some ums and gets names wrong.'
  }
  if (words.byCode) {
    return `Typed with the code on the printed page, as ${props.name}.`
  }
  return `Written down by ${words.by ?? 'someone in the family'}.`
})
const checked = computed(() => props.answer.words?.checkedBy ?? null)
</script>

<template>
  <!-- `ph-no-capture`: were analytics ever switched on, it must not record their words. -->
  <section aria-labelledby="words-heading" class="ph-no-capture flex flex-col gap-4">
    <h2 id="words-heading" class="sr-only">The words</h2>
    <!-- Beside the words as they scroll, so that it can be stopped from anywhere. -->
    <div v-if="answer.parts.length" class="sticky top-0 z-10 bg-default py-3 sm:top-16">
      <StoryPlayer ref="player" :parts="answer.parts" :src="`${api}/parts`" @at="place = $event" />
    </div>
    <img
      v-if="answer.page"
      :src="`${api}/page`"
      :alt="`The page ${name} wrote`"
      class="w-full rounded-sm border border-default bg-elevated"
    />

    <template v-if="!editing">
      <div v-if="sentences.length" class="flex flex-col gap-4 font-serif text-lg text-default">
        <p v-for="(paragraph, at) in paragraphs" :key="at">
          <template v-for="{ one, index } in paragraph" :key="index">
            <button
              v-if="one.at"
              type="button"
              class="cursor-pointer rounded-sm text-left hover:bg-accented focus-visible:outline-2 focus-visible:outline-primary"
              :class="{ 'bg-accented': heard === index }"
              @click="player?.playFrom(one.at.part, one.at.seconds)"
            >
              {{ one.text }}</button
            ><template v-else>{{ one.text }}</template>{{ ' ' }}
          </template>
        </p>
      </div>
      <p v-else class="text-muted">Nobody has written this down yet.</p>

      <p v-if="source" class="text-sm text-muted">
        {{ source }}
        <template v-if="checked !== null">
          {{ checked || 'Someone in the family' }}
          {{ answer.parts.length ? 'listened, and says' : 'says' }} that these are
          {{ mine ? 'your' : `${name}'s` }} words.
        </template>
        <template v-else>
          {{
            answer.words?.byCode
              ? `Nobody has said yet that it was ${mine ? 'you' : name}, so it is not printed in the book.`
              : 'Nobody has checked it yet, so it is not printed in the book.'
          }}
        </template>
      </p>
      <FailureAlert :message="failure" />
      <div v-if="!closed" class="flex flex-wrap gap-3">
        <UButton v-if="answer.words && checked === null" :loading="busy" @click="check">
          These are {{ mine ? 'my' : `${name}'s` }} words
        </UButton>
        <UButton
          :variant="answer.words ? 'outline' : 'solid'"
          :color="answer.words ? 'neutral' : 'primary'"
          @click="edit"
        >
          {{ answer.words ? 'Put them right' : 'Write down the words' }}
        </UButton>
        <UButton
          v-if="machine && !answer.words && answer.parts.length"
          color="neutral"
          variant="outline"
          :loading="busy"
          @click="askMachine"
        >
          Have a machine write it down
        </UButton>
      </div>
      <p v-if="machine && !answer.words && answer.parts.length" class="text-sm text-muted">
        The recording then goes to a machine at Cloudflare, where we keep it already. It is not kept
        there a second time, and nothing learns from it.
      </p>
      <UCollapsible v-if="answer.machine">
        <UButton color="neutral" variant="link" class="px-0" trailing-icon="i-lucide-chevron-down">
          What the machine heard
        </UButton>
        <template #content>
          <p class="pt-2 font-serif text-muted">{{ answer.machine.join(' ') }}</p>
        </template>
      </UCollapsible>
    </template>

    <form v-else class="flex flex-col gap-4" @submit.prevent="save">
      <UFormField
        :label="mine ? 'Your words' : `What ${name} said`"
        name="words"
        help="Put down what was said, not what was meant. Leave the ums in if you like. An empty line starts a new paragraph. Where you cannot make it out, write (cannot make this out)."
      >
        <UTextarea
          v-model="text"
          autofocus
          autoresize
          :rows="10"
          class="w-full"
          :ui="{ base: 'font-serif text-lg' }"
        />
      </UFormField>
      <UCheckbox
        v-model="listened"
        :label="mine ? 'These are my words' : `I have listened, and these are ${name}'s words`"
        description="Only then can they be printed in the book."
      />
      <FailureAlert :message="failure" />
      <div class="flex flex-wrap gap-3">
        <UButton type="submit" :loading="busy">Save the words</UButton>
        <UButton color="neutral" variant="ghost" @click="leave">Leave them as they were</UButton>
      </div>
      <p class="text-sm text-muted">What was there before is kept.</p>
    </form>
  </section>
</template>
