<script setup lang="ts">
// One month's gazette for every room a person posts from, on one page:
// choose each room's photos and who it goes to, make a proof of each, read them,
// then one step that hands over every room whose proof was opened. Each room
// goes through its own routes, so a room that cannot go never holds up the
// others, and nothing can be posted here that its own page would refuse.
import { roomIssueLabel } from '#layers/room/shared/utils/room-issue'

import {
  GAZETTE_PAGE_CHOICES,
  type GazettePostView,
  type PostRoomsView,
} from '../../shared/utils/print-types'

// `rooms.vue` is the list of rooms, not a parent of this page, so the address
// is given here and not by a `rooms/` folder. A change of month is a new page.
definePageMeta({ path: '/rooms/post', middleware: 'auth', key: (route) => route.fullPath })

const route = useRoute()
const { data: list } = await useFetch<PostRoomsView>('/api/print/rooms')
const postable = list.value?.postable ?? []
const asked = String(route.query.issue ?? '')
const issueId = postable.includes(asked) ? asked : (postable[0] ?? '')
const otherId = postable.find((id) => id !== issueId)
const label = issueId ? roomIssueLabel(issueId) : ''
const unfinished = postable[0] === issueId

const found = list.value?.rooms ?? []
const views = await Promise.all(
  found.map((room) =>
    useFetch<GazettePostView>(`/api/print/${room.id}/gazette/${issueId}`, {
      key: `print-room-${room.id}-${issueId}`,
    }),
  ),
)
const rooms = found.map((room, index) =>
  reactive({
    ...room,
    /** Taken out by the person: no proof is made and nothing is posted. */
    out: false,
    gazette: usePrintRoom(room.id, issueId, views[index]?.data.value ?? null),
  }),
)
type Room = (typeof rooms)[number]

// The printer's mode and the person's own address are the same in every room.
const any = computed(() => rooms.find((room) => room.gazette.view)?.gazette.view ?? null)
const refreshAll = () => Promise.all(rooms.map((room) => room.gazette.refresh()))

const count = printCount
const styles = [...gazetteStyleChoices]
const pageChoices = GAZETTE_PAGE_CHOICES.map((pages) => ({
  value: pages,
  label: `Up to ${pages} pages`,
}))
const pages = (room: Room) => count(room.gazette.proof?.pageCount ?? 0, 'page', 'pages')

/** Photos, pages and who it goes to can be chosen: nothing stands in the way but an address. */
const choosing = (room: Room) =>
  [null, 'no-address', 'no-return-address'].includes(room.gazette.stopped)
const open = (room: Room) =>
  room.gazette.stopped === null && !room.out && room.gazette.printing.photoIds.length > 0
const toProof = computed(() => rooms.filter((room) => open(room) && !room.gazette.proof))
const proofed = computed(() => rooms.filter((room) => open(room) && !!room.gazette.proof))
const toPost = computed(() => proofed.value.filter((room) => room.gazette.proofRead))
const unread = computed(() => proofed.value.filter((room) => !room.gazette.proofRead))

/** Where one room's gazette stands, in a sentence. */
function standing(room: Room): string {
  const gazette = room.gazette
  const to = gazette.recipient?.name
  if (gazette.busy === 'proof') return 'Making the proof.'
  if (gazette.busy === 'post') return 'On its way to the printer.'
  switch (gazette.stopped) {
    case 'nothing':
      return `Nothing to post. A gazette needs a photo or a check-in from ${label}.`
    case 'not-open':
      return 'Posting a gazette on paper is not open to you in this room.'
    case 'too-old':
      return "Only this month's gazette and last month's can be posted on paper."
    case 'posted':
      return `It has gone to the printer for ${to}. Each person gets one copy of an issue.`
    case 'full':
      return 'It has gone to every household the family may post it to.'
    case 'printer-off':
      return 'The printer is not set up yet. Nothing can be posted.'
    case 'no-recipient':
      return 'Nobody in this family has the gazette by post paid for them yet.'
    case 'no-address':
      return 'Nobody it can go to has an address on file yet.'
    case 'no-return-address':
      return 'Add your own address first.'
  }
  if (room.out) return 'Left out this time. Nothing is posted for this room.'
  if (!gazette.printing.photoIds.length)
    return 'No photo is chosen, so nothing is posted for this room.'
  if (!gazette.proof) return 'Ready for its proof.'
  return gazette.proofRead
    ? `Proof opened: ${pages(room)} for ${to}.${gazette.failure ? '' : ' It will be posted.'}`
    : `The proof is ready: ${pages(room)} for ${to}. Open it and read it through. It is not posted until you have.`
}

const working = ref<'proofs' | 'post' | null>(null)
const confirming = ref(false)
// One room at a time: each proof is a browser printing a page, and a room
// that fails says so under its own name while the next one goes ahead.
async function each(step: 'proofs' | 'post', batch: Room[], act: (room: Room) => Promise<unknown>) {
  working.value = step
  try {
    for (const room of batch) await act(room)
  } finally {
    working.value = null
  }
}
const makeProofs = (batch = toProof.value) =>
  each('proofs', [...batch], (room) => room.gazette.makeProof())
function postAll(batch = toPost.value) {
  confirming.value = false
  return each('post', [...batch], (room) => room.gazette.post())
}

useSeo({
  title: label ? `Post the gazettes, ${label}` : 'Post the gazettes',
  description: 'A month of each of your family rooms, printed and posted.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-8 py-8 sm:py-12">
    <header class="flex flex-col gap-2">
      <h1 class="text-3xl text-highlighted">
        Post the gazettes<template v-if="label">, {{ label }}</template>
      </h1>
      <p class="font-serif text-lg text-toned">
        The month's gazette from each of your family rooms, printed in colour and posted in an
        envelope: one proof a room, then one step for all of them.
      </p>
      <p v-if="otherId" class="text-toned">
        <ULink
          :to="{ path: '/rooms/post', query: unfinished ? { issue: otherId } : {} }"
          class="text-highlighted underline underline-offset-4"
        >
          Post {{ roomIssueLabel(otherId) }} instead</ULink
        >{{ unfinished ? '' : ', as it stands' }}.
      </p>
    </header>
    <WhoReads>
      Everyone in a family sees its room, and we could read it. A gazette you post is also read by
      the printer, Lob, which gets the address each goes to and yours. You see who each goes to and
      their state; only they see their address.
    </WhoReads>

    <p v-if="!rooms.length" class="font-serif text-lg text-toned">
      Posting a gazette on paper is not open to you yet.
    </p>

    <template v-else>
      <UAlert
        v-if="any?.mode === 'off'"
        color="neutral"
        variant="subtle"
        icon="i-lucide-printer"
        description="The printer is not set up yet. Nothing can be posted."
      />
      <UAlert
        v-else-if="any?.mode === 'test'"
        color="neutral"
        variant="subtle"
        icon="i-lucide-printer"
        description="The printer is in test mode. It makes a proof, and nothing is printed or posted."
      />
      <p v-if="unfinished" class="text-default">
        {{ label }} is not over. Each copy prints the photos chosen now: photos added later this
        month will not be in this copy, and each person gets one copy of a month.
      </p>

      <section
        v-for="room in rooms"
        :key="room.id"
        :aria-labelledby="`room-${room.id}`"
        class="flex flex-col gap-4 border-t border-default pt-8"
      >
        <h2 :id="`room-${room.id}`" class="text-2xl text-highlighted">
          The room of {{ room.name }}
        </h2>
        <PrintOrders
          v-if="room.gazette.view?.orders.length"
          :orders="room.gazette.view.orders"
          :busy="room.gazette.busy === 'stop'"
          @stop="room.gazette.stop"
        />

        <template v-if="choosing(room) && room.gazette.view">
          <UCheckbox
            :model-value="!room.out"
            label="Post this room's gazette"
            @update:model-value="room.out = $event !== true"
          />
          <template v-if="!room.out">
            <p v-if="!room.gazette.photos.length" class="text-muted">
              Nobody added a photo in {{ label }}, so nothing is posted for this room from here. A
              gazette that only says where people were can be posted from
              <ULink :to="`/room/${room.id}/post/${issueId}`" class="underline underline-offset-4"
                >this room's own page</ULink
              >.
            </p>
            <template v-else>
              <URadioGroup
                v-model="room.gazette.style"
                :items="styles"
                legend="How you put it together"
              />
              <p v-if="room.gazette.style === 'full'" class="text-muted">
                Choose which photos are printed, their order, the one on the front page, and what is
                written under each, for these copies only.
              </p>
              <PrintCurate
                v-if="room.gazette.style === 'full'"
                v-model:chosen="room.gazette.chosen"
                v-model:lead-id="room.gazette.leadId"
                v-model:edits="room.gazette.edits"
                :family-id="room.id"
                :photos="room.gazette.photos"
                :left-out="room.gazette.plan.leftOut"
              />
              <URadioGroup
                v-model="room.gazette.maxPages"
                :items="pageChoices"
                legend="How long it may run"
                orientation="horizontal"
              />
              <p class="text-default" aria-live="polite">
                {{ count(room.gazette.plan.placed.length, 'photo', 'photos') }},
                {{ room.gazette.size }}.
                <template v-if="room.gazette.plan.leftOut.length">
                  {{ count(room.gazette.plan.leftOut.length, 'photo does', 'photos do') }} not fit
                  and {{ room.gazette.plan.leftOut.length === 1 ? 'stays' : 'stay' }} in the album.
                  Let it run longer, or leave others out.
                </template>
              </p>
              <PrintRecipients
                v-model:recipient-id="room.gazette.recipientId"
                sub
                :family-id="room.id"
                :recipients="room.gazette.view.recipients"
              />
              <PrintWords
                v-if="room.gazette.recipient"
                v-model="room.gazette.words"
                sub
                :quick="room.gazette.style === 'quick'"
                :recipient-name="room.gazette.recipient.name"
              />
            </template>
          </template>
        </template>
        <template v-else>
          <!-- A copy that has gone is said by its own card, above. -->
          <p v-if="room.gazette.stopped !== 'posted'" class="text-muted">{{ standing(room) }}</p>
          <p v-else-if="!room.gazette.full" class="text-muted">
            Someone else in this room can still be sent this issue. Choose them here.
          </p>
          <PrintRecipients
            v-if="room.gazette.stopped === 'posted' && !room.gazette.full && room.gazette.view"
            v-model:recipient-id="room.gazette.recipientId"
            sub
            :family-id="room.id"
            :recipients="room.gazette.view.recipients"
          />
        </template>
      </section>

      <PrintMyAddress
        v-if="any?.allowed"
        class="border-t border-default pt-8"
        :family-id="rooms[0]!.id"
        :address="any.myAddress"
        heading="Your address, on the envelope"
        @changed="refreshAll()"
      >
        <p class="text-muted">
          Your own name and address go on every envelope, so each arrives as post from you, and
          comes back to you if it cannot be delivered. It has to be in the United States.
        </p>
      </PrintMyAddress>

      <section
        aria-labelledby="proofs-heading"
        class="flex flex-col gap-4 border-t border-default pt-8"
      >
        <h2 id="proofs-heading" class="text-2xl text-highlighted">
          Read the proofs, then post them
        </h2>
        <p class="text-muted">
          A proof is the gazette exactly as it will be printed. Making one sends nothing to the
          printer. A room is posted only once its proof has been opened.
        </p>
        <ul class="flex flex-col divide-y divide-default" aria-live="polite">
          <li v-for="room in rooms" :key="room.id" class="flex flex-col gap-2 py-3">
            <p class="text-default">
              <span class="text-highlighted">{{ room.name }}.</span> {{ standing(room) }}
            </p>
            <UAlert
              v-if="room.gazette.failure"
              color="error"
              variant="subtle"
              icon="i-lucide-circle-alert"
              :title="`${room.name} was not ${room.gazette.proof ? 'posted' : 'proofed'}`"
              :description="room.gazette.failure"
            />
            <div
              v-if="open(room) && (room.gazette.proof || room.gazette.failure)"
              class="flex flex-wrap items-center gap-3"
            >
              <UButton
                v-if="room.gazette.proof"
                :to="`${room.gazette.base}/orders/${room.gazette.proof.orderId}/proof`"
                target="_blank"
                external
                variant="outline"
                color="neutral"
                icon="i-lucide-file-text"
                :aria-label="`Open the proof for ${room.name}`"
                @click="room.gazette.proofRead = true"
                @auxclick="room.gazette.proofRead = true"
              >
                Open the proof
              </UButton>
              <UButton
                v-if="room.gazette.failure"
                variant="outline"
                color="neutral"
                :disabled="!!working"
                :aria-label="`${room.gazette.proof ? 'Post it again' : 'Make the proof again'}: ${room.name}`"
                @click="room.gazette.proof ? postAll([room]) : makeProofs([room])"
              >
                {{ room.gazette.proof ? 'Post it again' : 'Make the proof again' }}
              </UButton>
            </div>
          </li>
        </ul>
        <div class="flex flex-wrap items-center gap-3">
          <UButton
            :variant="toPost.length ? 'outline' : 'solid'"
            :color="toPost.length ? 'neutral' : 'primary'"
            :disabled="!toProof.length || working === 'post'"
            :loading="working === 'proofs'"
            @click="makeProofs()"
          >
            Make the proofs
          </UButton>
          <UButton
            v-if="proofed.length"
            :disabled="!toPost.length || working === 'proofs'"
            :loading="working === 'post'"
            @click="confirming = true"
          >
            Print and post {{ count(toPost.length, 'gazette', 'gazettes') }}
          </UButton>
        </div>
      </section>

      <PrintConfirmAll
        v-if="any?.myAddress"
        v-model:open="confirming"
        :label="label"
        :going="
          toPost.map((room) => ({
            id: room.id,
            name: room.name,
            pages: pages(room),
            recipient: room.gazette.recipient!,
          }))
        "
        :unread="unread.map((room) => room.name)"
        :return-name="any.myAddress.name"
        :test="any.mode === 'test'"
        @post="postAll()"
      />
    </template>

    <ULink to="/rooms" class="self-start underline underline-offset-4">Family rooms</ULink>
  </div>
</template>
