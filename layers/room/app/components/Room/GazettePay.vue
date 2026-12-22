<script setup lang="ts">
// Paying for one person's gazette: a month or a year, and whether it renews.
// Renewal starts ticked (owner, 2026-12-05: a monthly paper that stops after
// one issue is not what anyone bought), says what is charged and when, and one
// click here turns it off before paying. The card is asked for on Stripe's
// page, never here.
import {
  gazettePrice,
  type GazettePlan,
  type GazettePlanId,
} from '../../../shared/utils/room-gazette-post'

const props = defineProps<{
  familyId: string
  plans: GazettePlan[]
  /** Who it is posted to. Their address is on file. */
  person: { id: string; name: string; you: boolean; postOnly: boolean }
  /** Started on the gift page, which Stripe sends them back to. */
  gift?: boolean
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
const price = computed(() => {
  const chosen = props.plans.find((option) => option.id === plan.value)
  return chosen ? gazettePrice(chosen) : ''
})

async function pay() {
  busy.value = true
  failure.value = null
  try {
    const { url } = await $fetch<{ url: string }>(`/api/room/${props.familyId}/post/checkout`, {
      method: 'POST',
      body: { plan: plan.value, renew: renew.value, for: props.person.id, gift: props.gift },
    })
    await navigateTo(url, { external: true })
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
    busy.value = false
  }
}
</script>

<template>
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
          ? `You are charged ${price} again each ${length} until you cancel. Cancelling is one button on the gazette page.`
          : `You pay once, for one ${length}. It ends on its own and nothing more is charged.`
      "
    />
    <WhoReads>
      It is posted to the address on file for {{ person.you ? 'you' : person.name }}.
      <template v-if="person.postOnly">If you typed it, you see it and can correct it.</template>
      <template v-else-if="!person.you">
        If you typed it, you see it and can correct it once you have paid, until
        {{ person.name }} saves one themself. One they saved, only they see.
      </template>
      If it changes, the next gazette goes to the new one. Stripe takes the payment and asks for
      your card and billing address on its own page, and works out the tax from those.
    </WhoReads>
    <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />
    <UButton type="submit" class="self-start" :loading="busy">Pay for the gazette</UButton>
  </form>
</template>
