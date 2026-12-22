<script setup lang="ts">
// One answer: the recording, the page, and the words beside them.
import type { StoryBookPage } from '../../../../../../shared/utils/story-types'
import { yearDay } from '#layers/post/app/utils/dates'
import { howTold } from '../../../../../utils/story-words'

definePageMeta({ middleware: 'auth' })
const route = useRoute()
const familyId = String(route.params.family)
const home = `/room/${familyId}/stories/${String(route.params.book)}`
const { data: page, error, refresh } = await useFetch<StoryBookPage>(`/api${home}`)
const answer = computed(() =>
  page.value?.answers.find((one) => one.id === route.params.answer && !one.away),
)
const api = computed(() => `/api${home}/answers/${String(route.params.answer)}`)

const taking = ref(false)
const { busy, failure, run } = useInlineAction()
async function takeAway() {
  if (await run(() => $fetch(api.value, { method: 'DELETE' }))) await navigateTo(home)
}
useSeo({ title: 'An answer', description: 'What they said, and the words.', noindex: true })
</script>

<template>
  <div class="ph-no-capture mx-auto flex max-w-2xl flex-col gap-6 py-8 sm:py-12">
    <template v-if="error || !page || !answer">
      <FailureAlert message="That is not here any more." />
      <UButton :to="home" color="neutral" variant="outline" class="self-start">
        Back to the others
      </UButton>
    </template>
    <template v-else>
      <header class="flex flex-col gap-2">
        <ULink :to="home" class="text-sm text-muted underline underline-offset-4">
          {{ page.book.mine ? 'What you told them' : `What ${page.book.name} told you` }}
        </ULink>
        <h1 class="text-3xl text-highlighted">{{ answer.question ?? 'Something else' }}</h1>
        <p class="text-sm text-muted">
          {{ yearDay(answer.toldOn) }}. {{ howTold(answer, page.book.name) }}.
          <template v-if="answer.askedBy">Asked by {{ answer.askedBy }}.</template>
        </p>
      </header>
      <WhoReads>
        Everyone in {{ page.family.name }} can hear and read this, and we could too. Your letters
        stay encrypted.
      </WhoReads>

      <StoryWords
        :answer="answer"
        :name="page.book.name"
        :mine="page.book.mine"
        :api="api"
        :machine="page.machine"
        :closed="page.family.closed"
        @changed="refresh()"
      />

      <div class="border-t border-default pt-6">
        <UButton color="neutral" variant="link" class="px-0" @click="taking = true">
          {{ page.book.mine ? 'Take it back' : 'Take it away' }}
        </UButton>
      </div>
      <UModal
        v-model:open="taking"
        :title="page.book.mine ? 'Take this back?' : 'Take this away?'"
        :description="
          page.book.mine
            ? 'The family stops hearing it at once, and does not see that it was there. It is gone for good in 30 days. Until then you can put it back.'
            : 'Everyone stops hearing it at once, and sees that you took it away. It is gone for good in 30 days. Until then anyone in the family can put it back.'
        "
      >
        <template #footer>
          <div class="flex w-full flex-col gap-3">
            <FailureAlert :message="failure" />
            <div class="flex flex-wrap gap-3">
              <UButton color="error" :loading="busy" @click="takeAway">
                {{ page.book.mine ? 'Take it back' : 'Take it away' }}
              </UButton>
              <UButton color="neutral" variant="ghost" @click="taking = false">Keep it</UButton>
            </div>
          </div>
        </template>
      </UModal>
    </template>
  </div>
</template>
