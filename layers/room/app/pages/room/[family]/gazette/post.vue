<script setup lang="ts">
// The gazette by post: a printed gazette posted to someone in the family each
// month, at their own saved address. One person pays for a household; nobody
// else in the family has to. Of every household, whoever pays, the page shows
// who it is posted to by name and the state of their address; of the running households others pay for, also who pays, so that
// they can take over paying (RoomGazetteTakeover). An address is
// shown whole to the person it belongs to, and to a payer who typed it until
// that person saves one themself.
import type { GazettePost } from '../../../../../shared/utils/room-gazette-post'

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const familyId = String(route.params.family)

const { data, error, refresh } = await useFetch<GazettePost>(`/api/room/${familyId}/post`)

// Stripe sends the browser back with one of these. It says how the visit to
// checkout ended and nothing else: the household appears when Stripe tells the
// server it was paid, which can be a moment later.
const returned = computed(() => {
  const value = route.query.checkout
  return value === 'success' || value === 'canceled' || value === 'taken' ? value : null
})
const you = computed(() => data.value?.recipients.find((person) => person.you)?.id ?? null)
const postOnly = computed(
  () =>
    new Set(
      data.value?.recipients.filter((person) => person.postOnly).map((person) => person.id) ?? [],
    ),
)
const waiting = computed(() => returned.value === 'success' && !data.value?.mine.length)
const takingOver = computed(
  () =>
    returned.value === 'taken' &&
    !data.value?.others.some((household) => household.takeover === 'mine'),
)

useSeo({
  title: 'The gazette by post',
  description: "A family room's gazette, printed and posted to someone in the family each month.",
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-6 py-8 sm:py-12">
    <UAlert
      v-if="error || !data"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      description="You are not in that family."
    />

    <template v-else>
      <header>
        <p class="text-sm text-muted">The room of {{ data.family.name }}</p>
        <h1 class="text-3xl text-highlighted">The gazette by post</h1>
      </header>
      <RoomTabs :family-id="familyId" />
      <RoomNotice />
      <p class="font-serif text-lg text-toned">
        Each month's gazette, printed and posted to someone in the family. One person pays for each
        copy. Nobody else in the family pays, and reading the gazette here stays free.
      </p>

      <UAlert
        v-if="returned === 'canceled'"
        color="neutral"
        variant="subtle"
        description="Nothing was paid."
      />
      <UAlert
        v-else-if="waiting"
        color="neutral"
        variant="subtle"
        title="Paid."
        description="It can take a minute to show here."
        :actions="[
          { label: 'Look again', color: 'neutral', variant: 'outline', onClick: () => refresh() },
        ]"
      />

      <UAlert
        v-else-if="takingOver"
        color="neutral"
        variant="subtle"
        title="Done. Nothing was charged."
        description="It can take a minute to show here."
        :actions="[
          { label: 'Look again', color: 'neutral', variant: 'outline', onClick: () => refresh() },
        ]"
      />

      <PrintJoinQuestion :family-id="familyId" @changed="refresh()" />

      <section v-if="data.mine.length" aria-labelledby="mine-heading" class="flex flex-col gap-4">
        <h2 id="mine-heading" class="text-xl text-highlighted">
          {{ data.mine.length === 1 ? 'The household you pay for' : 'The households you pay for' }}
        </h2>
        <RoomGazetteHousehold
          v-for="household in data.mine"
          :key="household.id"
          :family-id="familyId"
          :household="household"
          :members="data.members"
          :post-only="postOnly.has(household.for.id ?? '')"
          :you="you"
          @changed="refresh()"
        />
      </section>

      <section
        v-if="data.others.length"
        aria-labelledby="others-heading"
        class="flex flex-col gap-4"
      >
        <h2 id="others-heading" class="text-xl text-highlighted">Paid for by someone else</h2>
        <RoomGazetteTakeover
          v-for="household in data.others"
          :key="household.id"
          :family-id="familyId"
          :household="household"
          @changed="refresh()"
        />
        <WhoReads>
          Everyone in this family sees who a gazette is posted to, the state of their address, and
          who pays for it. The address is seen by the person it is posted to, and by whoever typed
          it while they pay or can post without paying, until that person saves it themself.
        </WhoReads>
      </section>

      <RoomGazetteOffer
        v-if="data.available"
        :family-id="familyId"
        :plans="data.plans"
        :recipients="data.recipients"
        :another="data.mine.length > 0"
        :further="data.further"
        :pays-already="data.paysAlready"
        :further-plans="data.furtherPlans"
        @changed="refresh()"
      />
      <p v-else-if="!data.mine.length && !data.others.length" class="font-serif text-lg text-toned">
        The gazette by post is not for sale yet.
      </p>

      <p v-if="data.available" class="text-toned">
        For someone who has no account, or as a present:
        <ULink :to="`/room/${familyId}/gift`" class="text-highlighted underline underline-offset-4">
          give the gazette</ULink
        >, with a printed note from you to go ahead of it.
      </p>

      <PrintMyAddress :family-id="familyId" :address="data.myAddress" @changed="refresh()">
        <p class="text-muted">
          Where a gazette paid for you is posted, in the United States. You can change it or remove
          it here at any time.
        </p>
      </PrintMyAddress>
    </template>
  </div>
</template>
