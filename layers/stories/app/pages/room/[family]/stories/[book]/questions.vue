<script setup lang="ts">
// What is asked next, and what was asked. Anyone in the family may change what
// is still to come. What not to ask about, the code, and stopping are at the
// bottom, for whoever looks after the questions.
import { printStoryCode } from '../../../../../../shared/utils/story-code'
import type { StoryCare } from '../../../../../../shared/utils/questions'
import {
  STORY_QUESTION_MAX,
  type StoryQuestionsPage,
  type StoryQuestionView,
} from '../../../../../../shared/utils/story-types'
import { monthName } from '../../../../../utils/story-time'

definePageMeta({ middleware: 'auth' })
const route = useRoute()
const familyId = String(route.params.family)
const home = `/room/${familyId}/stories/${String(route.params.book)}`
const { data: page, error, refresh } = await useFetch<StoryQuestionsPage>(`/api${home}/questions`)
const name = computed(() => page.value?.book.name ?? 'They')

const toCome = computed(
  () => page.value?.questions.filter((q) => !q.printedIn && !q.declined) ?? [],
)
const asked = computed(
  () => page.value?.questions.filter((q) => q.printedIn && !q.declined).reverse() ?? [],
)
const declined = computed(() => page.value?.questions.filter((q) => q.declined) ?? [])

const { busy, failure, run } = useInlineAction()
const change = async (id: string, body: object) => {
  const done = await run(() => $fetch(`/api${home}/questions/${id}`, { method: 'PATCH', body }))
  await refresh()
  return done
}

// Choosing another one in place of `instead`.
const instead = ref<StoryQuestionView | null>(null)
const choosing = computed({
  get: () => instead.value !== null,
  set: (open) => {
    if (!open) instead.value = null
  },
})
const own = ref('')
const ANY = 'Any subject'
const theme = ref(ANY)
const themes = computed(() => [ANY, ...new Set(page.value?.choices.map((one) => one.theme) ?? [])])
const choices = computed(
  () => page.value?.choices.filter((one) => theme.value === ANY || one.theme === theme.value) ?? [],
)
async function put(body: { libraryId: string } | { text: string }) {
  if (instead.value && (await change(instead.value.id, { instead: body }))) {
    instead.value = null
    own.value = ''
  }
}

// For whoever looks after them.
const care = ref<StoryCare | null>(page.value?.book.care ?? null)
const tellUrl = computed(() => {
  const site = useRuntimeConfig().public.appUrl
  return new URL('/tell', site).host + '/tell'
})
const said = ref('')
const settle = async (body: object, then: string) => {
  said.value = ''
  if (await run(() => $fetch(`/api${home}`, { method: 'PATCH', body }))) said.value = then
  await refresh()
}
async function otherCode() {
  said.value = ''
  if (await run(() => $fetch(`/api${home}/code`, { method: 'POST' }))) {
    said.value = 'The code on pages printed before now has stopped working.'
  }
  await refresh()
}
async function lookAfter() {
  await run(() => $fetch(`/api${home}/look-after`, { method: 'POST' }))
  await refresh()
  care.value = page.value?.book.care ?? null
}
useSeo({ title: 'The questions', description: 'What a family asks, and when.', noindex: true })
</script>

<template>
  <div class="ph-no-capture mx-auto flex max-w-xl flex-col gap-8 py-8 sm:py-12">
    <FailureAlert v-if="error || !page" message="Those stories are not in this room." />
    <template v-else>
      <header class="flex flex-col gap-2">
        <ULink :to="home" class="text-sm text-muted underline underline-offset-4">
          {{ page.book.mine ? 'What you told them' : `What ${name} told you` }}
        </ULink>
        <h1 class="text-3xl text-highlighted">The questions</h1>
        <p class="font-serif text-lg text-toned">
          One is printed at the end of each month's gazette when it is posted to
          {{ page.book.name }}. Anyone in the family can change what is still to come, or ask one of
          their own.
        </p>
        <p v-if="!page.posted" class="text-muted">
          Nobody has it posted to {{ page.book.name }} yet, so nothing is printed. You can still ask
          when you are together, or
          <ULink
            :to="`/room/${page.family.id}/gazette/post`"
            class="text-primary underline underline-offset-2"
            >have the gazette posted to them</ULink
          >.
        </p>
      </header>
      <FailureAlert v-if="!choosing" :message="failure" />

      <p v-if="!page.book.asking" class="text-toned">
        No more questions are asked. Everything {{ name }} told you stays as it is.
      </p>
      <section v-else aria-labelledby="next-heading" class="flex flex-col gap-2">
        <h2 id="next-heading" class="text-xl text-highlighted">Still to come</h2>
        <ol class="flex flex-col divide-y divide-default">
          <li v-for="(one, at) in toCome" :key="one.id" class="flex flex-col gap-2 py-4">
            <p v-if="at === 0" class="text-sm text-muted">Next</p>
            <p class="font-display text-xl text-highlighted">{{ one.text }}</p>
            <p v-if="one.askedBy" class="text-sm text-muted">Asked by {{ one.askedBy }}</p>
            <div v-if="!page.family.closed" class="flex flex-wrap gap-x-4">
              <UButton
                color="neutral"
                variant="link"
                class="min-touch px-0"
                :aria-label="`Something else instead: ${one.text}`"
                @click="instead = one"
              >
                Something else instead
              </UButton>
              <UButton
                v-if="at > 0"
                color="neutral"
                variant="link"
                class="min-touch px-0"
                :disabled="busy"
                :aria-label="`Ask this next: ${one.text}`"
                @click="change(one.id, { next: true })"
              >
                Ask this next
              </UButton>
            </div>
          </li>
        </ol>
      </section>

      <section v-if="asked.length" aria-labelledby="asked-heading" class="flex flex-col gap-2">
        <h2 id="asked-heading" class="text-xl text-highlighted">Asked before</h2>
        <ul class="flex flex-col divide-y divide-default">
          <li v-for="one in asked" :key="one.id" class="py-3">
            <p class="text-default">{{ one.text }}</p>
            <p class="text-sm text-muted">
              {{ monthName(one.printedIn!) }}{{ one.askedBy ? `, asked by ${one.askedBy}` : '' }}
            </p>
          </li>
        </ul>
      </section>
      <section v-if="declined.length" aria-labelledby="not-heading" class="flex flex-col gap-2">
        <h2 id="not-heading" class="text-xl text-highlighted">Left out</h2>
        <p class="text-sm text-muted">{{ name }} would rather not. These are not asked again.</p>
        <ul class="flex flex-col divide-y divide-default">
          <li v-for="one in declined" :key="one.id" class="flex flex-col items-start gap-1 py-3">
            <p class="text-default">{{ one.text }}</p>
            <UButton
              color="neutral"
              variant="link"
              class="min-touch px-0"
              :disabled="busy"
              :aria-label="`That was a mistake: ${one.text}`"
              @click="change(one.id, { declined: false })"
            >
              That was a mistake
            </UButton>
          </li>
        </ul>
      </section>

      <section
        aria-labelledby="after-heading"
        class="flex flex-col gap-6 border-t border-default pt-6"
      >
        <h2 id="after-heading" class="text-xl text-highlighted">Looking after them</h2>
        <template v-if="page.book.lookAfter && care">
          <div v-if="page.book.code" class="flex flex-col gap-2">
            <p class="text-toned">
              {{ name }} can answer alone at
              <span class="text-highlighted">{{ tellUrl }}</span> with this code. It opens the
              question and a way to answer it, and nothing the family has said or shown.
            </p>
            <p class="font-mono text-2xl tracking-widest text-highlighted">
              {{ printStoryCode(page.book.code) }}
            </p>
            <UButton
              color="neutral"
              variant="outline"
              class="self-start"
              :loading="busy"
              @click="otherCode"
            >
              Change the code
            </UButton>
          </div>
          <form
            class="flex flex-col gap-6"
            @submit.prevent="
              settle({ care }, 'Saved. The questions still to come may have changed.')
            "
          >
            <StoryCare v-model="care" :name="name" />
            <UButton
              type="submit"
              color="neutral"
              variant="outline"
              class="self-start"
              :loading="busy"
            >
              Save what to leave alone
            </UButton>
          </form>
          <UButton
            v-if="!page.book.asking"
            class="self-start"
            :loading="busy"
            @click="
              settle({ asking: true }, 'Questions go in the gazette again, with another code.')
            "
          >
            Ask questions again
          </UButton>
        </template>
        <template v-else-if="!page.book.lookedAfterBy">
          <p class="text-toned">Nobody looks after these questions now.</p>
          <UButton class="self-start" :loading="busy" @click="lookAfter">I will do it</UButton>
        </template>
        <p v-else class="text-toned">
          {{ page.book.lookedAfterBy }} looks after what is asked and what is left alone.
        </p>

        <div v-if="page.book.asking" class="flex flex-col gap-2">
          <p class="text-sm text-muted">
            Anyone in the family can stop the questions, for any reason. What {{ name }} told you
            stays, and the printed code stops working.
          </p>
          <UButton
            color="neutral"
            variant="outline"
            class="self-start"
            :loading="busy"
            @click="settle({ asking: false }, 'No more questions are asked.')"
          >
            Ask no more questions
          </UButton>
        </div>
        <p role="status" class="text-sm text-muted">{{ said }}</p>
      </section>

      <UModal
        v-model:open="choosing"
        title="Something else instead"
        :ui="{ content: 'sm:max-w-xl' }"
      >
        <template #body>
          <div class="flex flex-col gap-6">
            <p class="text-muted">Instead of: {{ instead?.text }}</p>
            <FailureAlert :message="failure" />
            <form class="flex flex-col gap-3" @submit.prevent="put({ text: own })">
              <UFormField
                label="Ask your own"
                name="own"
                help="It is printed with your name, and everyone hears the answer. Do not ask about bank accounts, passwords or a will."
              >
                <UTextarea
                  v-model="own"
                  autoresize
                  :rows="2"
                  :maxlength="STORY_QUESTION_MAX"
                  class="w-full"
                />
              </UFormField>
              <UButton type="submit" class="self-start" :loading="busy" :disabled="!own.trim()">
                Ask this
              </UButton>
            </form>
            <UFormField label="Or choose one" name="theme">
              <USelect v-model="theme" :items="themes" class="w-full" />
            </UFormField>
            <ul class="flex flex-col divide-y divide-default">
              <li v-for="one in choices" :key="one.id" class="flex flex-col items-start gap-1 py-3">
                <p class="text-highlighted">{{ one.ask }}</p>
                <p v-if="one.help" class="text-sm text-muted">{{ one.help }}</p>
                <UButton
                  color="neutral"
                  variant="link"
                  class="min-touch px-0"
                  :disabled="busy"
                  :aria-label="`Ask this: ${one.ask}`"
                  @click="put({ libraryId: one.id })"
                >
                  Ask this
                </UButton>
              </li>
            </ul>
          </div>
        </template>
      </UModal>
    </template>
  </div>
</template>
