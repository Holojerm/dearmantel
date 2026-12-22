<script setup lang="ts">
// Starting a household: who in the family it is posted to, and then paying for
// it (GazettePay). It goes to that person's own saved address: one without one
// on file gets one here first, which the payer can correct until they save one
// themself.
import {
  gazetteAddressNote,
  gazettePrice,
  type GazettePlan,
  type GazettePlanId,
  type GazettePost,
} from '../../../shared/utils/room-gazette-post'

const props = defineProps<{
  familyId: string
  plans: GazettePlan[]
  /** Everyone in the family, this person first. */
  recipients: GazettePost['recipients']
  /** True when this person already pays for a household here. */
  another: boolean
  /** True when `plans` are the lower prices of a further household. */
  further: boolean
  /** True when this person already pays for a running household, in any family. */
  paysAlready: boolean
  /** What a further household would cost, where that is less than `plans`. */
  furtherPlans: GazettePlan[]
}>()

const emit = defineEmits<{ changed: [] }>()

// Someone who already gets it is not offered a second copy.
const open = computed(() => props.recipients.filter((person) => !person.gets))
const forId = ref<string | undefined>(open.value[0]?.id)
const chosen = computed(() => open.value.find((person) => person.id === forId.value) ?? null)
const people = computed(() =>
  open.value.map((person) => ({
    value: person.id,
    label: person.you ? `${person.name} (you)` : person.name,
    description: person.postOnly
      ? `Has no account. ${gazetteAddressNote(person.addressState)}`
      : gazetteAddressNote(person.addressState),
  })),
)

const LENGTH: Record<GazettePlanId, string> = { monthly: 'month', yearly: 'year' }
// "$5 a month or $50 a year".
const later = computed(() =>
  new Intl.ListFormat('en', { type: 'disjunction' }).format(
    props.furtherPlans.map((option) => `${gazettePrice(option)} a ${LENGTH[option.id]}`),
  ),
)
</script>

<template>
  <section aria-labelledby="offer-heading" class="flex flex-col gap-4">
    <h2 id="offer-heading" class="text-xl text-highlighted">
      {{ another ? 'Post it to someone else' : 'Post it to someone in the family' }}
    </h2>
    <p v-if="further && paysAlready" class="text-toned">
      You already pay for a gazette by post, so this one costs less.
    </p>
    <p v-else-if="further" class="text-toned">
      A household in this family already gets the gazette by post, so this one costs less.
    </p>
    <p v-else-if="furtherPlans.length" class="text-toned">
      Each further household is {{ later }}, for as long as it runs: another in this family, or
      another you pay for in any family room.
    </p>
    <p v-if="!open.length" class="text-toned">Everyone in the family gets it already.</p>
    <URadioGroup v-else v-model="forId" :items="people" legend="Who it is posted to" name="for" />
    <p v-if="chosen?.you && !chosen.addressState" class="text-toned">
      Add your address under "Your address" below first. It goes to that.
    </p>
    <RoomGazetteAddressFor
      v-else-if="chosen && !chosen.addressState"
      :key="chosen.id"
      :family-id="familyId"
      :member="chosen"
      @saved="emit('changed')"
    />
    <RoomGazettePay
      v-if="chosen?.addressState"
      :key="chosen.id"
      :family-id="familyId"
      :plans="plans"
      :person="chosen"
    />
  </section>
</template>
