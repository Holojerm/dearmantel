<script setup lang="ts">
// Posting one month's gazette on paper to one household: choose the photos,
// say where it goes and where it came from, read the proof, then one step
// that hands it to the printer. Nothing leaves before that step.
import { roomIssueLabel } from '#layers/room/shared/utils/room-issue'

import { GAZETTE_PAGE_CHOICES, type GazettePostView } from '../../../../../shared/utils/print-types'

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const familyId = String(route.params.family)
const issueId = String(route.params.issue)
const label = roomIssueLabel(issueId)

const { data } = await useFetch<GazettePostView>(`/api/print/${familyId}/gazette/${issueId}`)
const {
  base,
  view,
  refresh,
  tooOld,
  unfinished,
  photos,
  chosen,
  leadId,
  maxPages,
  householdId,
  household,
  plan,
  size,
  proof,
  busy,
  failure,
  alreadyPosted,
  full,
  stopped,
  makeProof,
  post: postProof,
  stop,
} = usePrintRoom(familyId, issueId, data.value ?? null)

const count = printCount
const pageChoices = GAZETTE_PAGE_CHOICES.map((pages) => ({
  value: pages,
  label: `Up to ${pages} pages`,
}))
const confirming = ref(false)
const ready = computed(() => stopped.value === null)
function post() {
  confirming.value = false
  return postProof()
}

useSeo({
  title: `Post the gazette, ${label}`,
  description: 'A month of a family room, printed and posted.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-8 py-8 sm:py-12">
    <template v-if="!view">
      <UAlert
        color="neutral"
        variant="subtle"
        icon="i-lucide-newspaper"
        description="There is nothing to post for that month. A gazette needs a photo or a check-in from it."
      />
      <ULink :to="`/room/${familyId}/gazette`" class="self-start underline underline-offset-4">
        Every issue
      </ULink>
    </template>

    <template v-else>
      <header class="flex flex-col gap-2">
        <p class="text-sm text-muted">The room of {{ view.issue.family.name }}</p>
        <h1 class="text-3xl text-highlighted">Post the gazette, {{ label }}</h1>
        <p class="font-serif text-lg text-toned">
          The month's gazette, printed in colour and posted in an envelope to one household.
        </p>
      </header>
      <WhoReads>
        Everyone in the family sees the room, and we could read it. A gazette you post is also read
        by the printer. Only you see the addresses you type here.
      </WhoReads>

      <p v-if="!view.allowed" class="font-serif text-lg text-toned">
        Posting a gazette on paper is not open to you yet.
      </p>

      <template v-else>
        <section
          v-if="view.orders.length"
          aria-labelledby="posted-heading"
          class="flex flex-col gap-4"
        >
          <h2 id="posted-heading" class="text-2xl text-highlighted">Already posted</h2>
          <PrintOrders :orders="view.orders" :busy="busy === 'stop'" @stop="stop" />
        </section>

        <p v-if="tooOld" class="font-serif text-lg text-toned">
          Only this month's gazette and last month's can be posted on paper. {{ label }} stays in
          the room to read.
        </p>

        <template v-else>
          <UAlert
            v-if="view.mode === 'off'"
            color="neutral"
            variant="subtle"
            icon="i-lucide-printer"
            description="The printer is not set up yet. Nothing can be posted."
          />
          <UAlert
            v-else-if="view.mode === 'test'"
            color="neutral"
            variant="subtle"
            icon="i-lucide-printer"
            description="The printer is in test mode. It makes a proof, and nothing is printed or posted."
          />

          <section aria-labelledby="photos-heading" class="flex flex-col gap-4">
            <h2 id="photos-heading" class="text-2xl text-highlighted">What goes in</h2>
            <p class="text-muted">
              Every photo of the month, oldest first. Leave it as it is, or choose which are
              printed, their order, and the one on the front page. Captions are printed as they are
              in the album.
            </p>
            <p v-if="unfinished" class="text-default">
              {{ label }} is not over. This copy prints the photos chosen now: photos added later
              this month will not be in this copy, and each household gets one copy of a month.
            </p>
            <p v-if="!photos.length" class="text-muted">
              Nobody added a photo in {{ label }}. The gazette says where people were.
            </p>
            <PrintCurate
              v-else
              v-model:chosen="chosen"
              v-model:lead-id="leadId"
              :family-id="familyId"
              :photos="photos"
              :left-out="plan.leftOut"
            />
            <URadioGroup
              v-model="maxPages"
              :items="pageChoices"
              legend="How long it may run"
              orientation="horizontal"
            />
            <p class="text-default" aria-live="polite">
              {{ count(plan.placed.length, 'photo', 'photos') }}, {{ size }}.
              <template v-if="plan.leftOut.length">
                {{ count(plan.leftOut.length, 'photo does', 'photos do') }} not fit and
                {{ plan.leftOut.length === 1 ? 'stays' : 'stay' }} in the album. Let it run longer,
                or leave others out.
              </template>
            </p>
          </section>

          <PrintAddresses
            v-model:household-id="householdId"
            :family-id="familyId"
            :households="view.households"
            :return-address="view.returnAddress"
            @changed="refresh()"
          />

          <section aria-labelledby="proof-heading" class="flex flex-col gap-4">
            <h2 id="proof-heading" class="text-2xl text-highlighted">
              Read the proof, then post it
            </h2>
            <UAlert
              v-if="failure"
              color="error"
              variant="subtle"
              icon="i-lucide-circle-alert"
              :description="failure"
            />
            <p v-if="alreadyPosted" class="text-muted">
              This gazette has already gone to {{ household?.name }}. Each household gets one copy
              of an issue.
            </p>
            <p v-else-if="full" class="text-muted">
              This gazette has gone to {{ count(view.posted, 'household', 'households') }}, which is
              every household the family may post it to.
            </p>
            <template v-else-if="!proof">
              <p class="text-muted">
                The proof is the gazette exactly as it will be printed. Making it sends nothing to
                the printer.
              </p>
              <UButton
                class="self-start"
                :disabled="!ready"
                :loading="busy === 'proof'"
                @click="makeProof"
              >
                Make the proof
              </UButton>
              <p v-if="!ready && view.mode !== 'off'" class="text-sm text-muted">
                Choose a household and add your return address first.
              </p>
            </template>
            <template v-else>
              <p class="text-default">
                The proof is ready: {{ count(proof.pageCount, 'page', 'pages') }} for
                {{ household?.name }}. Open it and read it through before you post it.
              </p>
              <div class="flex flex-wrap items-center gap-4">
                <UButton
                  :to="`${base}/orders/${proof.orderId}/proof`"
                  target="_blank"
                  external
                  variant="outline"
                  color="neutral"
                  icon="i-lucide-file-text"
                >
                  Open the proof
                </UButton>
                <UButton :loading="busy === 'post'" @click="confirming = true">
                  Print and post it
                </UButton>
              </div>
            </template>
          </section>

          <PrintConfirm
            v-if="proof && household && view.returnAddress"
            v-model:open="confirming"
            :label="label"
            :pages="count(proof.pageCount, 'page', 'pages')"
            :household="household"
            :return-name="view.returnAddress.name"
            :test="view.mode === 'test'"
            :busy="busy === 'post'"
            @post="post"
          />
        </template>
      </template>

      <PrintAllRoomsLink v-if="view.allowed && !tooOld" :issue-id="issueId" />

      <!-- This month's has no page to read until the month is over. -->
      <ULink
        :to="`/room/${familyId}/gazette${unfinished ? '' : `/${issueId}`}`"
        class="self-start underline underline-offset-4"
      >
        {{ unfinished ? 'Every issue' : 'Back to the gazette' }}
      </ULink>
    </template>
  </div>
</template>
