<script setup lang="ts">
// Giving someone the gazette by post, with a printed note from the giver to go
// ahead of it: who, where they live, where the giver lives, the words, reading
// the pages, paying. One step is open at a time, and which one is worked out
// from what is saved (gift-steps.ts), so this page can be left and come back to.
import type { LocalDate } from '#layers/post/shared/utils/calendar'
import { gazetteAddressNote } from '#layers/room/shared/utils/room-gazette-post'

import {
  giftable,
  giftStep,
  giftStepsBefore,
  type GiftStep,
} from '../../../../shared/utils/gift-steps'
import { GIFT_SETTLED_DAYS, GIFT_UNPAID_DAYS } from '../../../../shared/utils/gift-types'
import type { GiftView, GiftWords } from '../../../../shared/utils/gift-types'
import { addressLines } from '../../../utils/address-lines'
import { GIFT_TROUBLE_WORDS } from '../../../utils/gift-words'

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const familyId = String(route.params.family)
const { data: view, refresh } = await useFetch<GiftView>(`/api/print/${familyId}/gift`)

const personId = computed(() => (route.query.for ? String(route.query.for) : null))
const person = computed(
  () => (view.value && giftable(view.value).find((one) => one.id === personId.value)) || null,
)
const note = computed(() => (person.value && view.value?.notes[person.value.id]) || null)
const next = computed<GiftStep>(() => (view.value ? giftStep(view.value, personId.value) : 'who'))

/** An answered step opened again. Saving it goes back to the one that is next. */
const reopened = ref<GiftStep | null>(null)
const step = computed(() => reopened.value ?? next.value)
const answered = computed(() => giftStepsBefore(step.value))
const paid = computed(() => person.value?.gazette === 'mine')
const onSale = computed(() => !!view.value?.plans.length || paid.value)
const back = computed(() => {
  const value = route.query.checkout
  return value === 'success' || value === 'canceled' ? value : null
})

const TITLES: Record<GiftStep, string> = {
  who: 'Who is it for?',
  where: 'Where do they live?',
  from: 'Where do you live?',
  words: 'What do you want to say?',
  pages: 'Read the pages',
  pay: 'Pay for the gazette',
  placed: 'What happens now',
}
const heading = useTemplateRef<HTMLElement>('heading')
// The next step takes the place of the one just answered: a screen reader and
// the keyboard are taken to it, and nobody has to look for what changed.
watch(step, async () => {
  await nextTick()
  heading.value?.focus()
})

const summary = (which: GiftStep): string => {
  if (which === 'who') return person.value?.name ?? ''
  if (which === 'where') {
    const typed = person.value?.typed
    return typed ? addressLines(typed) : gazetteAddressNote(person.value?.addressState ?? null)
  }
  if (which === 'from') return view.value?.myAddress ? addressLines(view.value.myAddress) : ''
  if (which === 'words') return note.value ? firstWords(note.value.words.words) : ''
  if (which === 'pages') return 'You have read them, and they are right'
  return ''
}
const firstWords = (words: string) =>
  words.length > 60 ? `${words.slice(0, 57).trimEnd()}…` : words

/** A step can be opened again when there is something in it this person may change. */
const changeable = (which: GiftStep) =>
  which !== 'where' || !!person.value?.typed || !person.value?.addressState

const { busy, failure, run } = useInlineAction()
const doing = ref<'words' | 'make' | 'approve' | 'stop' | null>(null)
const notePath = computed(() => `/api/print/${familyId}/gift/${personId.value}`)

async function act(what: NonNullable<typeof doing.value>, work: () => Promise<unknown>) {
  doing.value = what
  const done = await run(work)
  // What is shown is what is saved, whether that worked or not.
  await refresh()
  doing.value = null
  return done
}

async function choose(id: string) {
  reopened.value = null
  await refresh()
  await navigateTo({ query: { for: id } }, { replace: true })
}
async function saved() {
  await refresh()
  reopened.value = null
}
const make = () => $fetch(`${notePath.value}/pages`, { method: 'POST' })
async function saveWords(words: GiftWords) {
  await act('words', async () => {
    await $fetch(`${notePath.value}/words`, { method: 'PUT', body: words })
    reopened.value = null
    await make()
  })
}
async function approve(arriveBy: LocalDate | null) {
  const done = await act('approve', () =>
    $fetch(`${notePath.value}/approve`, { method: 'POST', body: { arriveBy } }),
  )
  if (done) reopened.value = null
}
const stop = () => act('stop', () => $fetch(`${notePath.value}/stop`, { method: 'POST' }))

// The server notes that the pages were opened. It is asked when they come back
// to this tab, and once shortly after, for a browser that opens a PDF in place.
const opened = () => void setTimeout(refresh, 1500)
const visible = () => {
  if (document.visibilityState === 'visible' && note.value?.made && !note.value.read) refresh()
}
onMounted(() => document.addEventListener('visibilitychange', visible))
onBeforeUnmount(() => document.removeEventListener('visibilitychange', visible))

const stopped = computed(() => {
  if (note.value?.status !== 'stopped' || reopened.value) return null
  return [
    paid.value ? 'The gazette goes on.' : '',
    note.value.words.words
      ? `Your words are kept for ${GIFT_SETTLED_DAYS} days, if you change your mind.`
      : 'Its words are deleted here. You can write another.',
  ]
    .join(' ')
    .trim()
})
const trouble = computed(() =>
  note.value?.trouble && person.value
    ? GIFT_TROUBLE_WORDS[note.value.trouble](person.value.name)
    : null,
)

useSeo({
  title: 'Give the gazette',
  description: 'The family gazette by post, for someone else, with a printed note from you.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-6 py-8 sm:py-12">
    <FailureAlert v-if="!view" message="You are not in that family." />

    <template v-else>
      <header class="flex flex-col gap-2">
        <p class="text-sm text-muted">The room of {{ view.family.name }}</p>
        <h1 class="text-3xl text-highlighted">Give the gazette</h1>
        <p v-if="step === 'who'" class="font-serif text-lg text-toned">
          Each month the family's photos are printed and posted to them. The first gazette can be
          weeks away, so a note from you goes ahead of it, on paper, in your own words.
        </p>
      </header>

      <p v-if="!onSale" class="font-serif text-lg text-toned">
        The gazette by post is not for sale yet.
      </p>

      <template v-else>
        <WhoReads>
          We could read the note, and so could the companies that make, print and post it:
          Cloudflare makes the pages, and Lob prints them and gets both addresses. Nobody else in
          the family sees it here. They see who the gazette goes to, once it is paid for, and the
          state of the address.
        </WhoReads>
        <UAlert
          v-if="view.mode !== 'live'"
          color="neutral"
          variant="subtle"
          icon="i-lucide-printer"
          :description="
            view.mode === 'test'
              ? 'The printer is in test mode. The pages are real, and nothing is printed or posted.'
              : 'The printer is not set up yet. Nothing can be posted.'
          "
        />

        <UAlert
          v-if="back === 'canceled' && step === 'pay'"
          color="neutral"
          variant="subtle"
          :description="`Nothing was paid. The note is kept for ${GIFT_UNPAID_DAYS} days.`"
        />
        <UAlert
          v-else-if="back === 'success' && step === 'pay'"
          color="neutral"
          variant="subtle"
          title="Paid."
          description="It can take a minute to show here."
          :actions="[
            { label: 'Look again', color: 'neutral', variant: 'outline', onClick: () => refresh() },
          ]"
        />
        <UAlert
          v-if="trouble"
          color="warning"
          variant="subtle"
          icon="i-lucide-mail-warning"
          :description="trouble"
        />

        <UAlert
          v-if="stopped"
          color="neutral"
          variant="subtle"
          title="The note is stopped."
          :description="stopped"
        />

        <!-- What has been answered, each with its way back. -->
        <ul
          v-if="answered.length"
          class="flex flex-col divide-y divide-default border-y border-default"
        >
          <li
            v-for="which in answered"
            :key="which"
            class="flex items-baseline justify-between gap-4 py-3"
          >
            <div class="min-w-0">
              <p class="text-sm text-muted">{{ TITLES[which] }}</p>
              <p class="truncate text-default">{{ summary(which) }}</p>
            </div>
            <UButton
              v-if="changeable(which)"
              variant="link"
              color="neutral"
              class="min-touch p-0"
              :aria-label="`Change: ${TITLES[which]}`"
              @click="reopened = which"
            >
              Change
            </UButton>
          </li>
        </ul>

        <section aria-labelledby="step-heading" class="flex flex-col gap-4">
          <h2
            id="step-heading"
            ref="heading"
            tabindex="-1"
            class="text-2xl text-highlighted focus:outline-hidden"
          >
            {{ TITLES[step] }}
          </h2>
          <FailureAlert :message="failure" />

          <PrintGiftWho
            v-if="step === 'who'"
            :family-id="familyId"
            :people="giftable(view)"
            @chosen="choose"
            @changed="refresh()"
          />
          <template v-else-if="person">
            <RoomGazetteAddressFor
              v-if="step === 'where'"
              :family-id="familyId"
              :member="person"
              :typed="person.typed ? { address: person.typed } : null"
              @saved="saved"
            />
            <PrintMyAddress
              v-else-if="step === 'from'"
              :family-id="familyId"
              :address="view.myAddress"
              headed-by="step-heading"
              @changed="saved"
            >
              <p class="text-toned">
                Your own name and address go on the envelope, so it arrives as post from you, and
                comes back to you if it cannot be delivered. It has to be in the United States.
              </p>
            </PrintMyAddress>
            <PrintGiftWords
              v-else-if="step === 'words'"
              :family-id="familyId"
              :to="person.name"
              :from="view.myName"
              :words="note?.words ?? null"
              :busy="busy && doing === 'words'"
              @save="saveWords"
            />
            <PrintGiftPages
              v-else-if="step === 'pages' && note"
              :name="person.name"
              :note="note"
              :days="view.days"
              :src="`${notePath}/pages`"
              :paid="paid"
              :busy="busy && (doing === 'make' || doing === 'approve') ? doing : null"
              @make="act('make', make)"
              @opened="opened"
              @approve="approve"
            />
            <template v-else-if="step === 'pay'">
              <p class="text-toned">
                The gazette is paid from today, and the note costs nothing more. Nobody tells
                {{ person.name }} before the note does.
              </p>
              <p v-if="view.further" class="text-toned">
                A gazette is already paid for in this family, or by you, so this one costs less.
              </p>
              <RoomGazettePay
                :key="person.id"
                :family-id="familyId"
                :plans="view.plans"
                :person="{ ...person, you: false }"
                gift
              />
            </template>
            <PrintGiftPlaced
              v-else-if="step === 'placed' && note"
              :name="person.name"
              :note="note"
              :busy="doing === 'stop'"
              @stop="stop"
              @words="reopened = 'words'"
              @day="reopened = 'pages'"
            />
          </template>

          <UButton
            v-if="reopened"
            variant="link"
            color="neutral"
            class="self-start p-0"
            @click="reopened = null"
          >
            Leave it as it was
          </UButton>
        </section>
      </template>

      <ULink :to="`/room/${familyId}/gazette/post`" class="self-start underline underline-offset-4">
        The gazette by post
      </ULink>
    </template>
  </div>
</template>
