<script setup lang="ts">
// The printed book: what goes in, and the pages as they would be printed. The
// words are not changed here but on each answer, beside its recording.
import type { BookProblem } from '../../../../../../shared/utils/book-types'
import {
  STORY_DEDICATION_MAX,
  STORY_PHOTOS_PER_ANSWER,
  STORY_TITLE_MAX,
  type StoryBookPlan,
  type StoryPrintPage,
} from '../../../../../../shared/utils/story-types'
import { stampDay, yearDay } from '#layers/post/app/utils/dates'

definePageMeta({ middleware: 'auth' })
const route = useRoute()
const familyId = String(route.params.family)
const home = `/room/${familyId}/stories/${String(route.params.book)}`
const { data: page, error, refresh } = await useFetch<StoryPrintPage>(`/api${home}/book`)
const name = computed(() => page.value?.book.name ?? 'They')

const title = ref(page.value?.book.title ?? '')
const dedication = ref(page.value?.book.dedication ?? '')
const leftOut = ref<string[]>([...(page.value?.plan.leftOut ?? [])])
const order = ref<string[]>(page.value?.answers.map((one) => one.id) ?? [])
const photos = ref<Record<string, string[]>>({ ...page.value?.plan.photos })
const front = ref<string[]>(page.value?.plan.frontispiece ? [page.value.plan.frontispiece] : [])

const answers = computed(() =>
  order.value.flatMap((id) => page.value?.answers.filter((one) => one.id === id) ?? []),
)
const going = computed(() =>
  answers.value.filter((one) => one.ready && !leftOut.value.includes(one.id)),
)
const plan = computed<StoryBookPlan>(() => ({
  order: order.value,
  leftOut: leftOut.value,
  photos: Object.fromEntries(Object.entries(photos.value).filter(([, ids]) => ids.length)),
  frontispiece: front.value[0] ?? null,
}))
function include(id: string, now: boolean) {
  leftOut.value = now ? leftOut.value.filter((one) => one !== id) : [...leftOut.value, id]
}
function move(id: string, by: number) {
  const at = order.value.indexOf(id)
  const next = [...order.value]
  next.splice(at, 1)
  next.splice(at + by, 0, id)
  order.value = next
}

const picking = ref<string | null>(null)
const FRONT = 'front'
const pickerOpen = computed({
  get: () => picking.value !== null,
  set: (open) => {
    if (!open) picking.value = null
  },
})
const picked = computed({
  get: () => (picking.value === FRONT ? front.value : (photos.value[picking.value ?? ''] ?? [])),
  set: (ids) => {
    if (picking.value === FRONT) front.value = ids
    else if (picking.value) photos.value = { ...photos.value, [picking.value]: ids }
  },
})

const { busy, failure, run } = useInlineAction()
const said = ref('')
async function make() {
  said.value = 'Setting the pages. A long book takes a minute.'
  const done = await run(async () => {
    await $fetch(`/api${home}/book`, {
      method: 'PUT',
      body: { title: title.value, dedication: dedication.value, plan: plan.value },
    })
    await $fetch(`/api${home}/book`, { method: 'POST', timeout: 180_000 })
  }, 'The book could not be made. Try again.')
  said.value = done ? 'The book is made.' : ''
  await refresh()
}

const PROBLEMS: Record<BookProblem['code'], string> = {
  'too-few-pages': 'It is too short to be bound. A few more answers, and it can be.',
  'too-many-pages': 'It is too long for one book. Leave some answers out.',
  'odd-pages': 'The pages did not come out even. Make it again.',
  'page-size': 'A page came out the wrong size. Make it again.',
  'font-missing': 'Some letters could not be set. Make it again.',
  'has-links': 'There is a link in the file. Make it again.',
  'photo-too-small': 'A photo is too small to print. Take it out, or choose another.',
  'photo-soft': 'A photo will look a little soft on paper.',
  'cover-size': 'The cover came out the wrong size. Make it again.',
}
const problems = computed(
  () =>
    page.value?.edition?.problems.map((one) => ({
      ...one,
      text: `${PROBLEMS[one.code]}${one.chapter ? ` It is with answer ${one.chapter}.` : ''}`,
    })) ?? [],
)
useSeo({ title: 'The book', description: 'A year of answers, printed.', noindex: true })
</script>

<template>
  <div class="ph-no-capture mx-auto flex max-w-2xl flex-col gap-8 py-8 sm:py-12">
    <FailureAlert v-if="error || !page" message="Those stories are not in this room." />
    <template v-else>
      <header class="flex flex-col gap-2">
        <ULink :to="home" class="text-sm text-muted underline underline-offset-4">
          {{ page.book.mine ? 'What you told them' : `What ${name} told you` }}
        </ULink>
        <h1 class="text-3xl text-highlighted">The book</h1>
        <p class="font-serif text-lg text-toned">
          {{ page.book.mine ? 'Your' : `${name}'s` }} words as the family wrote them down, with the
          questions they answer. We add nothing to them and tidy nothing.
        </p>
      </header>
      <WhoReads>
        Everyone in {{ page.family.name }} can open the pages, and we could too. Your letters stay
        encrypted.
      </WhoReads>

      <p v-if="!page.answers.length" class="text-muted">Nothing has been told yet.</p>
      <form v-else class="flex flex-col gap-8" @submit.prevent="make">
        <div class="flex flex-col gap-4">
          <UFormField
            label="Title"
            name="title"
            :help="`Left empty, it is “What ${name} Told Us”.`"
          >
            <UInput v-model="title" :maxlength="STORY_TITLE_MAX" size="lg" class="w-full" />
          </UFormField>
          <UFormField label="Dedication" name="dedication" hint="If you want one">
            <UTextarea
              v-model="dedication"
              autoresize
              :rows="2"
              :maxlength="STORY_DEDICATION_MAX"
              class="w-full"
            />
          </UFormField>
          <div class="flex flex-wrap items-center gap-3">
            <UButton color="neutral" variant="outline" @click="picking = FRONT">
              {{
                front.length ? 'Change the photo beside the title' : 'Put a photo beside the title'
              }}
            </UButton>
            <UButton v-if="front.length" color="neutral" variant="ghost" @click="front = []">
              Leave it out
            </UButton>
          </div>
        </div>

        <section aria-labelledby="in-heading" class="flex flex-col gap-2">
          <h2 id="in-heading" class="text-xl text-highlighted">What goes in</h2>
          <ol class="flex flex-col divide-y divide-default">
            <li v-for="(one, at) in answers" :key="one.id" class="flex flex-col gap-2 py-4">
              <UCheckbox
                :model-value="one.ready && !leftOut.includes(one.id)"
                :disabled="!one.ready"
                :label="one.question ?? 'Something else'"
                :description="yearDay(one.toldOn)"
                @update:model-value="include(one.id, $event === true)"
              />
              <p v-if="!one.ready" class="pl-7 text-sm text-muted">
                <ULink
                  :to="`${home}/${one.id}`"
                  class="text-primary underline underline-offset-2"
                  >{{ one.written ? 'Check the words first' : 'Write down the words first' }}</ULink
                >. Only what somebody has checked is printed.
              </p>
              <div v-else class="flex flex-wrap gap-x-4 pl-7">
                <UButton
                  color="neutral"
                  variant="link"
                  class="min-touch px-0"
                  :aria-label="`${photos[one.id]?.length ? 'Change its photos' : 'Add photos'}: ${one.question ?? 'Something else'}`"
                  @click="picking = one.id"
                >
                  {{ photos[one.id]?.length ? 'Change its photos' : 'Add photos' }}
                </UButton>
                <UButton
                  v-if="at > 0"
                  color="neutral"
                  variant="link"
                  class="min-touch px-0"
                  :aria-label="`Earlier: ${one.question ?? 'Something else'}`"
                  @click="move(one.id, -1)"
                >
                  Earlier
                </UButton>
                <UButton
                  v-if="at < answers.length - 1"
                  color="neutral"
                  variant="link"
                  class="min-touch px-0"
                  :aria-label="`Later: ${one.question ?? 'Something else'}`"
                  @click="move(one.id, 1)"
                >
                  Later
                </UButton>
              </div>
            </li>
          </ol>
        </section>

        <FailureAlert :message="failure" />
        <div v-if="!page.family.closed" class="flex flex-col gap-3">
          <UButton
            type="submit"
            size="lg"
            class="self-start"
            :loading="busy"
            :disabled="!going.length"
          >
            Make the pages
          </UButton>
          <p role="status" class="text-sm text-muted">{{ said }}</p>
        </div>
      </form>

      <section
        v-if="page.edition"
        aria-labelledby="read-heading"
        class="flex flex-col gap-4 border-t border-default pt-6"
      >
        <h2 id="read-heading" class="text-xl text-highlighted">Read it first</h2>
        <p class="text-toned">
          Made on {{ stampDay(page.edition.madeAt) }}, {{ page.edition.pages }} pages. These are the
          files a printer would get. They are kept until {{ stampDay(page.edition.until) }}, and you
          can make them again.
        </p>
        <div class="flex flex-wrap gap-3">
          <UButton
            :to="`/api${home}/book/inside.pdf?made=${page.edition.id}`"
            external
            target="_blank"
            color="neutral"
            variant="outline"
          >
            Open the pages
          </UButton>
          <UButton
            :to="`/api${home}/book/cover.pdf?made=${page.edition.id}`"
            external
            target="_blank"
            color="neutral"
            variant="outline"
          >
            Open the cover
          </UButton>
        </div>
        <ul v-if="problems.length" class="flex list-disc flex-col gap-1 pl-5 text-toned">
          <li v-for="(one, at) in problems" :key="at">{{ one.text }}</li>
        </ul>
        <p class="text-toned">
          We cannot print books yet. The two files are yours to keep, or to take to a printer near
          you.
        </p>
      </section>

      <StoryPhotos
        v-model:open="pickerOpen"
        v-model="picked"
        :family-id="familyId"
        :title="picking === FRONT ? 'Beside the title' : 'With this answer'"
        :max="picking === FRONT ? 1 : STORY_PHOTOS_PER_ANSWER"
      />
    </template>
  </div>
</template>
