<script setup lang="ts">
// Where one room's gazette goes. The households are the person's own to add
// and remove, and nobody else in the family sees them.
import type { PostalAddress, SavedAddress } from '../../../shared/utils/print-types'
import { addressLines } from '../../utils/address-lines'

const props = defineProps<{
  familyId: string
  households: SavedAddress[]
  /** Under a room's own heading, on the page that posts for every room. */
  sub?: boolean
}>()
const emit = defineEmits<{ changed: [] }>()
const householdId = defineModel<string | null>('householdId', { required: true })

const base = computed(() => `/api/print/${props.familyId}`)
const headingId = useId()
const busy = ref(false)
const failure = ref<string | null>(null)
const adding = ref(false)

async function act(request: () => Promise<unknown>) {
  busy.value = true
  failure.value = null
  try {
    await request()
    emit('changed')
    return true
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
    return false
  } finally {
    busy.value = false
  }
}

async function add(address: PostalAddress) {
  let saved: SavedAddress | undefined
  const done = await act(async () => {
    saved = await $fetch<SavedAddress>(`${base.value}/households`, {
      method: 'POST',
      body: address,
    })
  })
  if (done && saved) {
    householdId.value = saved.id
    adding.value = false
  }
}
const remove = (id: string) =>
  act(async () => {
    await $fetch(`${base.value}/addresses/${id}`, { method: 'DELETE' })
    if (householdId.value === id) householdId.value = null
  })

const choices = computed(() =>
  props.households.map((home) => ({
    value: home.id,
    label: home.name,
    description: addressLines(home),
  })),
)
</script>

<template>
  <!-- One landmark a page under this name: under a room it is a group. -->
  <component
    :is="sub ? 'div' : 'section'"
    :role="sub ? 'group' : undefined"
    :aria-labelledby="headingId"
    class="flex flex-col gap-4"
  >
    <component
      :is="sub ? 'h3' : 'h2'"
      :id="headingId"
      class="text-highlighted"
      :class="sub ? 'text-xl' : 'text-2xl'"
    >
      Where it goes
    </component>
    <p class="text-muted">
      One household in the United States. The printer checks the address with the post office before
      we keep it.
    </p>
    <URadioGroup
      v-if="households.length"
      :model-value="householdId ?? undefined"
      :items="choices"
      legend="Post it to"
      @update:model-value="householdId = String($event)"
    />
    <UButton
      v-if="householdId"
      variant="link"
      color="neutral"
      class="self-start p-0"
      :disabled="busy"
      @click="remove(householdId)"
    >
      Remove the chosen household
    </UButton>
    <UAlert
      v-if="failure"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="failure"
    />
    <PrintAddressForm
      v-if="adding || !households.length"
      name-label="Who it is for"
      submit-label="Save the household"
      :section="`household-${familyId}`"
      :busy="busy"
      @submit="add"
    />
    <UButton v-else variant="outline" color="neutral" class="self-start" @click="adding = true">
      Add another household
    </UButton>
  </component>
</template>
