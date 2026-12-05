<script setup lang="ts">
// A running household someone else in the family pays for, as a member who
// does not pay sees it: who it is posted to, by name and state, and who
// pays, never the address. "Pay for this myself" takes over paying from the day what is paid
// for runs out: the card is asked for on Stripe's page now and first charged
// that day, nobody is refunded and nobody pays twice. Until that day either
// of the two people can undo it in one step.
import {
  gazetteAddressNote,
  gazettePrice,
  type GazetteOtherHousehold,
  type GazettePlanId,
} from '../../../shared/utils/room-gazette-post'

const props = defineProps<{ familyId: string; household: GazetteOtherHousehold }>()
const emit = defineEmits<{ changed: [] }>()

const plan = ref<GazettePlanId>(props.household.plans[0]?.id ?? 'monthly')
const busy = ref(false)
const failure = ref<string | null>(null)

const LENGTH: Record<GazettePlanId, string> = { monthly: 'month', yearly: 'year' }
const choices = computed(() =>
  props.household.plans.map((option) => ({
    value: option.id,
    label: `A ${LENGTH[option.id]}, ${gazettePrice(option)}`,
  })),
)
const chosen = computed(() => props.household.plans.find((option) => option.id === plan.value))
const day = computed(() =>
  new Date(props.household.until).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }),
)
const base = computed(() => `/api/room/${props.familyId}/post/${props.household.id}`)

async function pay() {
  busy.value = true
  failure.value = null
  try {
    const { url } = await $fetch<{ url: string }>(`${base.value}/takeover`, {
      method: 'POST',
      body: { plan: plan.value },
    })
    await navigateTo(url, { external: true })
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
    busy.value = false
  }
}

async function keep() {
  busy.value = true
  failure.value = null
  try {
    await $fetch(`${base.value}/keep`, { method: 'POST' })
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
    <p class="font-serif text-lg text-highlighted">
      Posted to {{ household.for.name }}: {{ gazetteAddressNote(household.for.addressState) }}
    </p>

    <template v-if="household.takeover === 'mine'">
      <p class="text-toned">
        You pay for this from {{ day
        }}<template v-if="household.plan"
          >: {{ gazettePrice(household.plan) }} a {{ LENGTH[household.plan.id] }}, first charged
          that day</template
        >. Until then {{ household.paidBy }} pays, and nothing is charged to you.
      </p>
      <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />
      <UButton class="self-start" color="neutral" variant="outline" :loading="busy" @click="keep">
        Do not take it over
      </UButton>
    </template>

    <p v-else-if="household.takeover === 'taken'" class="text-toned">
      {{ household.paidBy }} pays for it until {{ day }}. From that day {{ household.by }} pays.
    </p>

    <p v-else-if="household.takeover === 'soon'" class="text-toned">
      {{ household.paidBy }} pays for it until {{ day }}. That is too soon to change who pays before
      it. You can take over after that day.
    </p>

    <form v-else class="flex flex-col gap-4" @submit.prevent="pay">
      <p class="text-toned">
        {{ household.paidBy }} pays for it until {{ day }}. You can pay from that day instead.
        Nothing is charged before it, nobody is refunded, and nobody pays twice.
      </p>
      <p v-if="household.further" class="text-toned">
        It is the lower price, because you already pay for a gazette by post or another household in
        this family gets one.
      </p>
      <UFormField
        label="How long"
        :name="`plan-${household.id}`"
        help="Tax, where it applies, is added at checkout."
      >
        <URadioGroup v-model="plan" :items="choices" />
      </UFormField>
      <p v-if="chosen" class="text-toned">
        Your card is first charged {{ gazettePrice(chosen) }} on {{ day }}, then each
        {{ LENGTH[chosen.id] }} until you cancel. Cancelling is one button on this page.
        {{ household.paidBy }} is told by email, and either of you can undo it before {{ day }}. The
        address stays as it is, and you see it from the day you pay.
      </p>
      <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />
      <UButton type="submit" class="self-start" :loading="busy">Pay for this myself</UButton>
    </form>
  </article>
</template>
