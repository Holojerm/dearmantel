<script setup lang="ts">
// One household the gazette is posted to, as the person who pays sees it:
// where it goes, the day it is paid until, and one button. Cancelling is that
// button and nothing else: no questions, no offers. It ends on the day already
// paid for and can be turned back on until then.
//
// The payer can also ask someone else in the family to pay instead
// (GazetteAsk). Once someone has taken over, the card says who and from which
// day, and its one button keeps paying with the person who pays now.
import {
  GAZETTE_ADDRESS_KEPT_DAYS,
  type GazetteHousehold,
} from '../../../shared/utils/room-gazette-post'

const props = defineProps<{
  familyId: string
  household: GazetteHousehold
  /** The other people in the family, whom the payer can ask to pay instead. */
  members: { id: string; name: string }[]
}>()
const emit = defineEmits<{ changed: [] }>()

const busy = ref(false)
const failure = ref<string | null>(null)
// What the button just did. Stripe tells the server a moment later, so the
// page says it from the answer rather than waiting to read it back.
const renews = ref(props.household.renews)
watch(
  () => props.household.renews,
  (value) => (renews.value = value),
)

const day = computed(() =>
  props.household.until
    ? new Date(props.household.until).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      })
    : null,
)
const place = computed(() =>
  [props.household.city, props.household.region, props.household.postalCode]
    .filter(Boolean)
    .join(', '),
)

async function keep() {
  busy.value = true
  failure.value = null
  try {
    await $fetch(`/api/room/${props.familyId}/post/${props.household.id}/keep`, { method: 'POST' })
    emit('changed')
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
  } finally {
    busy.value = false
  }
}

async function setRenewal(renew: boolean) {
  busy.value = true
  failure.value = null
  try {
    await $fetch(`/api/room/${props.familyId}/post/${props.household.id}/renewal`, {
      method: 'POST',
      body: { renew },
    })
    renews.value = renew
    emit('changed')
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <article class="flex flex-col gap-3 border-t border-default pt-4">
    <address class="font-serif text-lg not-italic text-highlighted">
      {{ household.recipient }}<br />
      {{ household.line1 }}<br />
      <template v-if="household.line2">{{ household.line2 }}<br /></template>
      {{ place }}<br />
      {{ household.country }}
    </address>

    <p v-if="household.state === 'starting'" class="text-toned">
      Paid. The day it is paid until shows here within a minute.
    </p>
    <p v-else-if="household.state === 'late'" class="text-toned">
      The last payment did not go through. Stripe will try the card again and emails you about it.
    </p>
    <p v-else-if="household.state === 'ended'" class="text-toned">
      This has ended. We delete the address {{ GAZETTE_ADDRESS_KEPT_DAYS }} days after it ends.
    </p>
    <p v-else-if="household.takeover" class="text-toned">
      Paid until {{ day }}. From that day {{ household.takeover.by }} pays for it. You are charged
      nothing more, and nothing is refunded.
    </p>
    <p v-else-if="renews" class="text-toned">
      Paid until {{ day }}. It renews that day, and you are charged again then.
    </p>
    <p v-else class="text-toned">
      Paid until {{ day }}. It ends that day, and nothing more is charged.
    </p>

    <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />

    <UButton
      v-if="household.takeover"
      class="self-start"
      color="neutral"
      variant="outline"
      :loading="busy"
      @click="keep"
    >
      Keep paying for it myself
    </UButton>
    <template v-else-if="household.state === 'running' || household.state === 'late'">
      <UButton
        v-if="renews"
        class="self-start"
        color="neutral"
        variant="outline"
        :loading="busy"
        @click="setRenewal(false)"
      >
        Cancel the gazette
      </UButton>
      <UButton
        v-else-if="household.state === 'running'"
        class="self-start"
        color="neutral"
        variant="outline"
        :loading="busy"
        @click="setRenewal(true)"
      >
        Renew it on {{ day }}
      </UButton>
      <RoomGazetteAsk
        v-if="household.state === 'running' && members.length"
        :family-id="familyId"
        :household-id="household.id"
        :members="members"
        :day="day"
      />
    </template>
  </article>
</template>
