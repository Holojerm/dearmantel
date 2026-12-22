<script setup lang="ts">
// What somebody told the family, the last first.
import type { StoryCopy } from '../../../../../../shared/utils/story-copy'
import type { StoryBookPage } from '../../../../../../shared/utils/story-types'
import { saveFile } from '#layers/post/app/utils/save-file'
import { buildStoryCopy } from '../../../../../utils/build-story-copy'

definePageMeta({ middleware: 'auth' })
const route = useRoute()
const familyId = String(route.params.family)
const home = `/room/${familyId}/stories/${String(route.params.book)}`
const { data: page, error, refresh } = await useFetch<StoryBookPage>(`/api${home}`)
const title = computed(() =>
  page.value?.book.mine ? 'What you told them' : `What ${page.value?.book.name ?? 'they'} told you`,
)
const { busy, failure, run } = useInlineAction()
const said = ref('')

async function keep() {
  said.value = 'Fetching the recordings…'
  const done = await run(async () => {
    const copy = await $fetch<StoryCopy>(`/api${home}/copy`)
    const built = await buildStoryCopy(copy, `/api${home}/answers`, new Date(), (at, of) => {
      said.value = `Fetching ${at} of ${of}…`
    })
    saveFile(built.blob, built.name)
    said.value = built.missing
      ? 'Saved. Something had been taken away since, and was left out.'
      : 'Saved.'
  }, 'The copy could not be made. Check your connection and try again.')
  if (!done) said.value = ''
}
useSeo({ title, description: 'Answers a family keeps.', noindex: true })
</script>

<template>
  <div class="ph-no-capture mx-auto flex max-w-2xl flex-col gap-6 py-8 sm:py-12">
    <template v-if="error || !page">
      <FailureAlert message="Those stories are not in this room." />
      <UButton :to="`/room/${familyId}`" color="neutral" variant="outline" class="self-start">
        Back to the room
      </UButton>
    </template>
    <template v-else>
      <header>
        <p class="text-sm text-muted">The room of {{ page.family.name }}</p>
        <h1 class="text-3xl text-highlighted">{{ title }}</h1>
      </header>
      <RoomTabs :family-id="familyId" />
      <WhoReads>
        Everyone in {{ page.family.name }} can hear and read these, and we could too. Your letters
        stay encrypted.
      </WhoReads>

      <div v-if="!page.family.closed" class="flex flex-wrap gap-3">
        <!-- Loaded afresh: only the page it opens may use the microphone. -->
        <UButton :to="`/tell/${familyId}/${page.book.id}`" external size="lg" icon="i-lucide-mic">
          {{
            page.unfinished.length
              ? 'Go on with a recording'
              : page.book.mine
                ? 'Tell them something'
                : `Record ${page.book.name}`
          }}
        </UButton>
        <UButton :to="`${home}/add`" size="lg" color="neutral" variant="outline">
          {{ page.book.mine ? 'Add a page you wrote' : 'Add a page they wrote' }}
        </UButton>
      </div>
      <nav :aria-label="title" class="flex flex-wrap gap-x-6 gap-y-2">
        <ULink
          :to="`${home}/questions`"
          class="min-touch inline-flex items-center text-primary underline underline-offset-4"
        >
          The questions
        </ULink>
        <ULink
          :to="`${home}/book`"
          class="min-touch inline-flex items-center text-primary underline underline-offset-4"
        >
          The book
        </ULink>
      </nav>

      <p v-if="!page.answers.length" class="text-muted">Nothing has been told yet.</p>
      <StoryAnswer
        v-for="answer in page.answers"
        :key="answer.id"
        :answer="answer"
        :name="page.book.name"
        :home="home"
        :api="`/api${home}/answers`"
        @changed="refresh()"
      />

      <section
        v-if="page.answers.length"
        aria-labelledby="copy-heading"
        class="flex flex-col gap-3 border-t border-default pt-6"
      >
        <h2 id="copy-heading" class="text-xl text-highlighted">Keep a copy</h2>
        <p class="text-toned">
          Every recording as it was recorded, every page, the words with what they were before, and
          a page that plays them in any browser. Keep it somewhere that is not with us.
        </p>
        <FailureAlert :message="failure" />
        <div class="flex flex-wrap items-center gap-4">
          <UButton color="neutral" variant="outline" :loading="busy" @click="keep">
            Keep a copy
          </UButton>
          <p role="status" class="text-sm text-muted">{{ said }}</p>
        </div>
      </section>
    </template>
  </div>
</template>
