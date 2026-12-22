<script setup lang="ts">
// A page they wrote, as a photograph, or what they said as somebody typed it.
import { prepareRoomPhoto } from '#layers/room/app/utils/prepare-room-photo'
import {
  STORY_TYPED_MAX,
  type StoryQuestionsPage,
} from '../../../../../../shared/utils/story-types'
import { today } from '../../../../../utils/story-time'

definePageMeta({ middleware: 'auth' })
const route = useRoute()
const familyId = String(route.params.family)
const home = `/room/${familyId}/stories/${String(route.params.book)}`
const { data: page, error } = await useFetch<StoryQuestionsPage>(`/api${home}/questions`)
const ELSE = 'else'
const questions = computed(() => {
  const all = page.value?.questions.filter((one) => !one.declined) ?? []
  const printed = all.filter((one) => one.printedIn).reverse()
  return [
    ...[...printed, ...all.filter((one) => !one.printedIn)].map((one) => ({
      value: one.id,
      label: one.text,
    })),
    { value: ELSE, label: 'Something else' },
  ]
})
const question = ref<string>(questions.value[0]?.value ?? ELSE)
const toldOn = ref(today())
const way = ref<'page' | 'typed'>('page')
const ways = [
  { value: 'page', label: 'A photo of the page' },
  { value: 'typed', label: 'Typed, with no page' },
]
const file = ref<File | null>(null)
const text = ref('')
const { busy, failure, run } = useInlineAction()
useUnsaved(() => way.value === 'typed' && !!text.value.trim())

async function add() {
  const questionId = question.value === ELSE ? null : question.value
  if (way.value === 'typed' && !text.value.trim()) {
    failure.value = 'There is nothing written yet.'
    return
  }
  const picked = file.value
  if (way.value === 'page' && !picked) {
    failure.value = 'Choose a photo of the page first.'
    return
  }
  await run(async () => {
    let answer: { id: string }
    if (way.value === 'typed') {
      answer = await $fetch(`/api${home}/answers/typed`, {
        method: 'POST',
        body: { questionId, toldOn: toldOn.value, text: text.value },
      })
    } else {
      const { full, width, height } = await prepareRoomPhoto(picked!).catch(() => {
        throw Object.assign(new Error('unreadable'), {
          statusCode: 400,
          data: { message: 'This browser cannot open that photo. Try another.' },
        })
      })
      const form = new FormData()
      form.append('file', full, 'page.jpg')
      form.append('width', String(width))
      form.append('height', String(height))
      form.append('toldOn', toldOn.value)
      if (questionId) form.append('questionId', questionId)
      answer = await $fetch(`/api${home}/answers/page`, { method: 'POST', body: form })
    }
    text.value = ''
    await navigateTo(`${home}/${answer.id}`)
  })
}
useSeo({ title: 'Add a page', description: 'What they wrote, kept with the rest.', noindex: true })
</script>

<template>
  <div class="ph-no-capture mx-auto flex max-w-xl flex-col gap-6 py-8 sm:py-12">
    <template v-if="error || !page">
      <FailureAlert message="Those stories are not in this room." />
    </template>
    <template v-else>
      <header class="flex flex-col gap-2">
        <ULink :to="home" class="text-sm text-muted underline underline-offset-4">
          {{ page.book.mine ? 'What you told them' : `What ${page.book.name} told you` }}
        </ULink>
        <h1 class="text-3xl text-highlighted">Add a page</h1>
      </header>
      <WhoReads>
        Everyone in {{ page.family.name }} will see it, and we could too. Your letters stay
        encrypted.
      </WhoReads>
      <form class="flex flex-col gap-6" @submit.prevent="add">
        <UFormField label="Which question does it answer?" name="question">
          <USelect v-model="question" :items="questions" size="lg" class="w-full" />
        </UFormField>
        <UFormField label="When did they tell it?" name="told-on">
          <UInput v-model="toldOn" type="date" min="1900-01-01" :max="today()" size="lg" />
        </UFormField>
        <URadioGroup v-model="way" :items="ways" legend="What do you have?" />
        <UFormField
          v-if="way === 'page'"
          label="The page"
          name="page"
          help="Lay it flat in daylight and take it from straight above. It is printed in the book as it is."
        >
          <UInput
            type="file"
            accept="image/*"
            size="lg"
            class="w-full"
            @change="file = ($event.target as HTMLInputElement).files?.[0] ?? null"
          />
        </UFormField>
        <UFormField
          v-else
          :label="page.book.mine ? 'Your answer' : `What ${page.book.name} said`"
          name="text"
          help="Their words, as they came. It says that you typed it."
        >
          <UTextarea
            v-model="text"
            autoresize
            :rows="8"
            :maxlength="STORY_TYPED_MAX"
            class="w-full"
            :ui="{ base: 'font-serif text-lg' }"
          />
        </UFormField>
        <FailureAlert :message="failure" />
        <UButton type="submit" size="lg" class="self-start" :loading="busy">
          Add it to the stories
        </UButton>
      </form>
    </template>
  </div>
</template>
