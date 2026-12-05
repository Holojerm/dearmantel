<script setup lang="ts">
// Paying for a household's gazette: a month or a year, and whether it renews.
// Renewal starts ticked (owner, 2026-12-05: a monthly paper that stops after
// one issue is not what anyone bought), says what is charged and when, and one
// click here turns it off before paying. The card and the address are asked
// for on Stripe's page, never here.
import {
  GAZETTE_ADDRESS_KEPT_DAYS,
  gazettePrice,
  type GazettePlan,
  type GazettePlanId,
} from '../../../shared/utils/room-gazette-post'

const props = defineProps<{
  familyId: string
  plans: GazettePlan[]
  countries: string[]
  /** True when this person already pays for a household here. */
  another: boolean
  /** True when `plans` are the lower prices of a further household. */
  further: boolean
  /** True when this person already pays for a running household, in any family. */
  paysAlready: boolean
  /** What a further household would cost, where that is less than `plans`. */
  furtherPlans: GazettePlan[]
}>()

const plan = ref<GazettePlanId>(props.plans[0]?.id ?? 'monthly')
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

const names = new Intl.DisplayNames(['en'], { type: 'region' })
// "the United States", "the United Kingdom", "Canada".
const named = (code: string) => (names.of(code) ?? code).replace(/^United /, 'the United ')
const where = computed(() =>
  new Intl.ListFormat('en', { type: 'disjunction' }).format(props.countries.map(named)),
)

async function pay() {
  busy.value = true
  failure.value = null
  try {
    const { url } = await $fetch<{ url: string }>(`/api/room/${props.familyId}/post/checkout`, {
      method: 'POST',
      body: { plan: plan.value, renew: renew.value },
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
      {{ another ? 'Post it to another household' : 'Post it to a household' }}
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
    <form class="flex flex-col gap-4" @submit.prevent="pay">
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
        Only you see the address. Stripe takes the payment and asks for the address on its own page;
        we keep the address to post the gazette and delete it
        {{ GAZETTE_ADDRESS_KEPT_DAYS }} days after the last one you paid for.
        <template v-if="countries.length">It can be posted to an address in {{ where }}.</template>
      </WhoReads>
      <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />
      <UButton type="submit" class="self-start" :loading="busy">Pay for the gazette</UButton>
    </form>
  </section>
</template>
