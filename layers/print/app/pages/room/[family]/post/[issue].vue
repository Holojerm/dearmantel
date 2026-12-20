<script setup lang="ts">
// Posting one month's gazette on paper to people in the family: choose the
// photos, tick who gets it, read each one's proof, then one step that hands
// them to the printer. Nothing leaves before that step. A copy goes to that
// person's own saved address, which the poster is shown only if they posted
// without paying and typed it, until that person saves their own; otherwise
// only their name and state. The poster's own address goes on the envelope.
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
  style,
  edits,
  recipientIds,
  places,
  setWords,
  plan,
  size,
  copies,
  toProof,
  toPost,
  unread,
  readProof,
  busy,
  stopFailure,
  stopped,
  makeProofs,
  post: postProofs,
  stop,
} = usePrintRoom(familyId, issueId, data.value ?? null)

const count = printCount
const styles = [...gazetteStyleChoices]
const pageChoices = GAZETTE_PAGE_CHOICES.map((pages) => ({
  value: pages,
  label: `Up to ${pages} pages`,
}))
/** This person may add addresses here: they post without paying. */
const adds = computed(() => !!view.value?.recipients.some((person) => person.typing))
const confirming = ref(false)
const ready = computed(() => stopped.value === null && copies.value.length > 0)
function post() {
  confirming.value = false
  return postProofs()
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
          The month's gazette, printed in colour and posted in an envelope to the people in the
          family you tick.
        </p>
      </header>
      <WhoReads>
        Everyone in the family sees the room, and we could read it. A gazette you post is also read
        by the printer, Lob, which gets the address it goes to and yours. You see who it goes to and
        their state here, not their address<template v-if="adds"
          >, unless you added it for them and they have not saved their own</template
        >.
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
          <UAlert
            v-if="stopFailure"
            color="error"
            variant="subtle"
            icon="i-lucide-circle-alert"
            :description="stopFailure"
          />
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
            <URadioGroup
              v-if="photos.length"
              v-model="style"
              :items="styles"
              legend="How you put it together"
            />
            <p v-if="style === 'full'" class="text-muted">
              Choose which photos are printed, their order, the one on the front page, and what is
              written under each. A caption or day you change here is for these copies only: the
              album keeps its own.
            </p>
            <p v-if="unfinished" class="text-default">
              {{ label }} is not over. This copy prints the photos chosen now: photos added later
              this month will not be in this copy, and each person gets one copy of a month.
            </p>
            <p v-if="!photos.length" class="text-muted">
              Nobody added a photo in {{ label }}. The gazette says where people were.
            </p>
            <PrintCurate
              v-else-if="style === 'full'"
              v-model:chosen="chosen"
              v-model:lead-id="leadId"
              v-model:edits="edits"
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

          <PrintRecipients
            v-model:recipient-ids="recipientIds"
            :family-id="familyId"
            :recipients="view.recipients"
            :posted-to="view.postedTo"
            :places="places"
            @saved="refresh()"
          />

          <PrintWords
            v-for="copy in copies"
            :key="copy.recipient.id"
            :model-value="copy.words"
            :quick="style === 'quick'"
            :recipient-name="copy.recipient.name"
            :plan="copy.plan"
            :plain="plan"
            @update:model-value="setWords(copy.recipient.id, $event)"
          />

          <PrintMyAddress
            :family-id="familyId"
            :address="view.myAddress"
            heading="Your address, on the envelope"
            @changed="refresh()"
          >
            <p class="text-muted">
              Your own name and address go on the envelope, so it arrives as post from you, and
              comes back to you if it cannot be delivered. It has to be in the United States. If you
              live somewhere else you cannot post a gazette yet: we will not put a company's address
              on your family's post.
            </p>
          </PrintMyAddress>

          <section aria-labelledby="proof-heading" class="flex flex-col gap-4">
            <h2 id="proof-heading" class="text-2xl text-highlighted">
              Read the proofs, then post them
            </h2>
            <p v-if="stopped === 'posted'" class="text-muted">
              This gazette has gone to everyone it can go to. Each person gets one copy of an issue.
            </p>
            <p v-else-if="stopped === 'full'" class="text-muted">
              This gazette has gone to {{ count(view.posted, 'household', 'households') }}, which is
              every household the family may post it to.
            </p>
            <template v-else>
              <p class="text-muted">
                A proof is the gazette exactly as it will be printed. Making one sends nothing to
                the printer. A copy is posted only once its proof has been opened.
              </p>
              <ul v-if="ready" class="flex flex-col divide-y divide-default" aria-live="polite">
                <PrintCopy
                  v-for="copy in copies"
                  :key="copy.recipient.id"
                  :copy="copy"
                  :name="copy.recipient.name"
                  :base="base"
                  :disabled="!!busy"
                  @read="readProof(copy.recipient.id)"
                  @retry="
                    copy.proof ? postProofs([copy.recipient.id]) : makeProofs([copy.recipient.id])
                  "
                />
              </ul>
              <div class="flex flex-wrap items-center gap-3">
                <UButton
                  :variant="toPost.length ? 'outline' : 'solid'"
                  :color="toPost.length ? 'neutral' : 'primary'"
                  :disabled="!ready || !toProof.length || busy === 'post'"
                  :loading="busy === 'proof'"
                  @click="makeProofs()"
                >
                  {{ copies.length > 1 ? 'Make the proofs' : 'Make the proof' }}
                </UButton>
                <UButton
                  v-if="ready && (toPost.length || unread.length)"
                  :disabled="!toPost.length || busy === 'proof'"
                  :loading="busy === 'post'"
                  @click="confirming = true"
                >
                  Print and post {{ count(toPost.length, 'copy', 'copies') }}
                </UButton>
              </div>
              <p v-if="!ready && view.mode !== 'off'" class="text-sm text-muted">
                Tick who it goes to and add your own address first.
              </p>
            </template>
          </section>

          <PrintConfirm
            v-if="view.myAddress"
            v-model:open="confirming"
            :label="label"
            :going="
              toPost.map((copy) => ({
                id: copy.recipient.id,
                name: copy.recipient.name,
                pages: count(copy.proof?.pageCount ?? 0, 'page', 'pages'),
                addressState: copy.recipient.addressState,
              }))
            "
            :unread="unread.map((copy) => copy.recipient.name)"
            :return-name="view.myAddress.name"
            :test="view.mode === 'test'"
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
