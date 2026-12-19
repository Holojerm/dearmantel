<script setup lang="ts">
// Paying for a household's gazette: who in the family it is posted to, a
// month or a year, and whether it renews. A household is a member, and it goes
// to their own saved address: one without one on file gets one here first,
// which the payer can correct until they save one themself. Renewal starts
// ticked (owner, 2026-12-05: a monthly paper that stops after one issue is not
// what anyone bought), says what is charged and when, and one click here turns
// it off before paying. The card is asked for on Stripe's page, never here.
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

const plan = ref<GazettePlanId>(props.plans[0]?.id ?? 'monthly')
// Someone who already gets it is not offered a second copy.
const open = computed(() => props.recipients.filter((person) => !person.gets))
const forId = ref<string | undefined>(open.value[0]?.id)
const chosen = computed(() => open.value.find((person) => person.id === forId.value) ?? null)
const people = computed(() =>
  open.value.map((person) => ({
    value: person.id,
    label: person.you ? `${person.name} (you)` : person.name,
    description: gazetteAddressNote(person.addressState),
  })),
)
const renew = ref(true)
const busy = ref(false)
const failure = ref<string | null>(null)

const LENGTH: Record<GazettePlanId, string> = { monthly: 'month', yearly: 'year' }
const choices = computed(() =>
  props.plans.map((option) => ({
    value: option.id,
    label: `A ${LENGTH[option.id]}, ${gazettePrice(option)}`,
  })),
)
const length = computed(() => LENGTH[plan.value])
// "$5 a month or $50 a year".
const later = computed(() =>
  new Intl.ListFormat('en', { type: 'disjunction' }).format(
    props.furtherPlans.map((option) => `${gazettePrice(option)} a ${LENGTH[option.id]}`),
  ),
)
const price = computed(() => {
  const chosen = props.plans.find((option) => option.id === plan.value)
  return chosen ? gazettePrice(chosen) : ''
})

async function pay() {
  if (!chosen.value?.addressState) return
  busy.value = true
  failure.value = null
  try {
    const { url } = await $fetch<{ url: string }>(`/api/room/${props.familyId}/post/checkout`, {
      method: 'POST',
      body: { plan: plan.value, renew: renew.value, for: chosen.value.id },
    })
    await navigateTo(url, { external: true })
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
    busy.value = false
  }
}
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
    <form v-if="chosen?.addressState" class="flex flex-col gap-4" @submit.prevent="pay">
      <UFormField label="How long" name="plan" help="Tax, where it applies, is added at checkout.">
        <URadioGroup v-model="plan" :items="choices" />
      </UFormField>
      <UCheckbox
        v-model="renew"
        name="renew"
        :label="`Renew it each ${length}`"
        :description="
          renew
            ? `You are charged ${price} again each ${length} until you cancel. Cancelling is one button on this page.`
            : `You pay once, for one ${length}. It ends on its own and nothing more is charged.`
        "
      />
      <WhoReads>
        It is posted to the address on file for {{ chosen.you ? 'you' : chosen.name }}.
        <template v-if="!chosen.you">
          If you typed it, you see it and can correct it once you have paid, until
          {{ chosen.name }} saves one themself. One they saved, only they see.
        </template>
        If it changes, the next gazette goes to the new one. Stripe takes the payment and asks for
        your card and billing address on its own page, and works out the tax from those.
      </WhoReads>
      <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />
      <UButton type="submit" class="self-start" :loading="busy">Pay for the gazette</UButton>
    </form>
  </section>
</template>
