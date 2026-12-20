<script setup lang="ts">
// One month's gazette for every room a person posts from, on one page: choose
// each room's photos, tick who gets it, make a proof of each copy, read them,
// then one step that hands over every copy whose proof was opened. Each room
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
/** This person may add addresses here: they post without paying. */
const adds = computed(() =>
  rooms.some((room) => room.gazette.view?.recipients.some((person) => person.typing)),
)

const count = printCount
const styles = [...gazetteStyleChoices]
const pageChoices = GAZETTE_PAGE_CHOICES.map((pages) => ({
  value: pages,
  label: `Up to ${pages} pages`,
}))

/** Photos, pages and who it goes to can be chosen: nothing stands in the way but an address. */
const choosing = (room: Room) =>
  [null, 'no-address', 'no-return-address'].includes(room.gazette.stopped)
const open = (room: Room) =>
  room.gazette.stopped === null && !room.out && room.gazette.printing.photoIds.length > 0

/** Why nothing goes from a room with no copy to show, in a sentence. */
function standing(room: Room): string {
  switch (room.gazette.stopped) {
    case 'nothing':
      return `Nothing to post. A gazette needs a photo or a check-in from ${label}.`
    case 'not-open':
      return 'Posting a gazette on paper is not open to you in this room.'
    case 'too-old':
      return "Only this month's gazette and last month's can be posted on paper."
    case 'posted':
      return 'It has gone to everyone it can go to. Each person gets one copy of an issue.'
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
  if (!room.gazette.printing.photoIds.length)
    return 'No photo is chosen, so nothing is posted for this room.'
  return 'Nobody is ticked, so nothing is posted for this room.'
}

// Every copy that may go, whichever room it is of.
interface Going {
  room: Room
  copy: GazetteCopy
  id: string
  name: string
}
const copiesOf = (room: Room): Going[] =>
  open(room)
    ? room.gazette.copies.map((copy) => ({
        room,
        copy,
        id: `${room.id}:${copy.recipient.id}`,
        name: `${room.name}, for ${copy.recipient.name}`,
      }))
    : []
const going = computed(() => rooms.flatMap(copiesOf))
const toProof = computed(() => going.value.filter(({ copy }) => !copy.proof))
const toPost = computed(() => going.value.filter(({ copy }) => copy.proof && copy.proofRead))
const unread = computed(() => going.value.filter(({ copy }) => copy.proof && !copy.proofRead))

const working = ref<'proofs' | 'post' | null>(null)
const confirming = ref(false)
// One copy at a time, whichever room it is of.
async function each(
  step: 'proofs' | 'post',
  batch: Going[],
  act: (one: Going) => Promise<unknown>,
) {
  working.value = step
  try {
    for (const one of batch) await act(one)
  } finally {
    working.value = null
  }
}
const makeProofs = (batch = toProof.value) =>
  each('proofs', [...batch], ({ room, copy }) => room.gazette.makeProofs([copy.recipient.id]))
function postAll(batch = toPost.value) {
  confirming.value = false
  return each('post', [...batch], ({ room, copy }) => room.gazette.post([copy.recipient.id]))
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
        envelope: a proof of each copy, then one step for all of them.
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
      their state here, not their address<template v-if="adds"
        >, unless you added it for them and they have not saved their own</template
      >.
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
        <UAlert
          v-if="room.gazette.stopFailure"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :description="room.gazette.stopFailure"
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
                v-model:recipient-ids="room.gazette.recipientIds"
                sub
                :family-id="room.id"
                :recipients="room.gazette.view.recipients"
                :posted-to="room.gazette.view.postedTo"
                :places="room.gazette.places"
                @saved="refreshAll()"
              />
              <PrintWords
                v-for="copy in room.gazette.copies"
                :key="copy.recipient.id"
                :model-value="copy.words"
                sub
                :quick="room.gazette.style === 'quick'"
                :recipient-name="copy.recipient.name"
                :plan="copy.plan"
                :plain="room.gazette.plan"
                @update:model-value="room.gazette.setWords(copy.recipient.id, $event)"
              />
            </template>
          </template>
        </template>
        <p v-else class="text-muted">{{ standing(room) }}</p>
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
          printer. A copy is posted only once its proof has been opened.
        </p>
        <ul class="flex flex-col divide-y divide-default" aria-live="polite">
          <template v-for="room in rooms" :key="room.id">
            <li v-if="!copiesOf(room).length" class="py-3">
              <p class="text-default">
                <span class="text-highlighted">{{ room.name }}.</span> {{ standing(room) }}
              </p>
            </li>
            <PrintCopy
              v-for="one in copiesOf(room)"
              :key="one.id"
              :copy="one.copy"
              :name="one.name"
              :base="room.gazette.base"
              :disabled="!!working"
              @read="room.gazette.readProof(one.copy.recipient.id)"
              @retry="one.copy.proof ? postAll([one]) : makeProofs([one])"
            />
          </template>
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
            v-if="toPost.length || unread.length"
            :disabled="!toPost.length || working === 'proofs'"
            :loading="working === 'post'"
            @click="confirming = true"
          >
            Print and post {{ count(toPost.length, 'copy', 'copies') }}
          </UButton>
        </div>
      </section>

      <PrintConfirm
        v-if="any?.myAddress"
        v-model:open="confirming"
        :label="label"
        :going="
          toPost.map(({ id, name, copy }) => ({
            id,
            name,
            pages: count(copy.proof?.pageCount ?? 0, 'page', 'pages'),
            addressState: copy.recipient.addressState,
          }))
        "
        :unread="unread.map((one) => one.name)"
        :return-name="any.myAddress.name"
        :test="any.mode === 'test'"
        @post="postAll()"
      />
    </template>

    <ULink to="/rooms" class="self-start underline underline-offset-4">Family rooms</ULink>
  </div>
</template>
