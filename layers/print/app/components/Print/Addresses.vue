<script setup lang="ts">
// Where the gazette goes and where it says it came from. Both are the
// person's own to add and remove, and nobody else in the family sees them.
import type { PostalAddress, SavedAddress } from '../../../shared/utils/print-types'

const props = defineProps<{
  familyId: string
  households: SavedAddress[]
  returnAddress: SavedAddress | null
}>()
const emit = defineEmits<{ changed: [] }>()
const householdId = defineModel<string | null>('householdId', { required: true })

const base = computed(() => `/api/print/${props.familyId}`)
const busy = ref(false)
const failure = ref<{ where: 'household' | 'return'; message: string } | null>(null)
const adding = ref(false)
const changingReturn = ref(false)

const lines = (address: PostalAddress) =>
  [address.line1, address.line2, `${address.city}, ${address.state} ${address.zip}`]
    .filter(Boolean)
    .join(', ')

async function act(where: 'household' | 'return', request: () => Promise<unknown>) {
  busy.value = true
  failure.value = null
  try {
    await request()
    emit('changed')
    return true
  } catch (caught) {
    failure.value = { where, message: apiErrorMessage(caught, 'That did not work. Try again.') }
    return false
  } finally {
    busy.value = false
  }
}

async function addHousehold(address: PostalAddress) {
  let saved: SavedAddress | undefined
  const done = await act('household', async () => {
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
async function saveReturn(address: PostalAddress) {
  const done = await act('return', () =>
    $fetch(`${base.value}/return-address`, { method: 'PUT', body: address }),
  )
  if (done) changingReturn.value = false
}
const remove = (where: 'household' | 'return', id: string) =>
  act(where, async () => {
    await $fetch(`${base.value}/addresses/${id}`, { method: 'DELETE' })
    if (householdId.value === id) householdId.value = null
  })

const choices = computed(() =>
  props.households.map((home) => ({ value: home.id, label: home.name, description: lines(home) })),
)
</script>

<template>
  <div class="flex flex-col gap-8">
    <section aria-labelledby="household-heading" class="flex flex-col gap-4">
      <h2 id="household-heading" class="text-2xl text-highlighted">Where it goes</h2>
      <p class="text-muted">
        One household in the United States. The printer checks the address with the post office
        before we keep it.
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
        @click="remove('household', householdId)"
      >
        Remove the chosen household
      </UButton>
      <UAlert
        v-if="failure?.where === 'household'"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="failure.message"
      />
      <PrintAddressForm
        v-if="adding || !households.length"
        name-label="Who it is for"
        submit-label="Save the household"
        section="household"
        :busy="busy"
        @submit="addHousehold"
      />
      <UButton v-else variant="outline" color="neutral" class="self-start" @click="adding = true">
        Add another household
      </UButton>
    </section>

    <section aria-labelledby="return-heading" class="flex flex-col gap-4">
      <h2 id="return-heading" class="text-2xl text-highlighted">Your return address</h2>
      <p class="text-muted">
        Your own name and address go on the envelope, so it arrives as post from you, and comes back
        to you if it cannot be delivered. It has to be in the United States. If you live somewhere
        else you cannot post a gazette yet: we will not put a company's address on your family's
        post.
      </p>
      <div v-if="returnAddress && !changingReturn" class="flex flex-col gap-2">
        <p class="text-default">
          <span class="text-highlighted">{{ returnAddress.name }}</span>
          <br />
          {{ lines(returnAddress) }}
        </p>
        <div class="flex flex-wrap gap-x-6 gap-y-2">
          <UButton variant="link" color="neutral" class="p-0" @click="changingReturn = true">
            Change your return address
          </UButton>
          <UButton
            variant="link"
            color="neutral"
            class="p-0"
            :disabled="busy"
            @click="remove('return', returnAddress.id)"
          >
            Remove your return address
          </UButton>
        </div>
      </div>
      <UAlert
        v-if="failure?.where === 'return'"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="failure.message"
      />
      <PrintAddressForm
        v-if="!returnAddress || changingReturn"
        name-label="Your name"
        submit-label="Save your return address"
        section="return"
        :busy="busy"
        @submit="saveReturn"
      />
    </section>
  </div>
</template>
