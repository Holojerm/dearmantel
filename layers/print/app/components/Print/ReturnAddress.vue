<script setup lang="ts">
// Where a gazette says it came from: the person's own address, one for every
// room they post from. Nobody else is shown it.
import type { PostalAddress, SavedAddress } from '../../../shared/utils/print-types'
import { addressLines } from '../../utils/address-lines'

const props = defineProps<{
  /** Any room the person may post from: the address is theirs, whichever family. */
  familyId: string
  returnAddress: SavedAddress | null
}>()
const emit = defineEmits<{ changed: [] }>()

const base = computed(() => `/api/print/${props.familyId}`)
const busy = ref(false)
const failure = ref<string | null>(null)
const changing = ref(false)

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

async function save(address: PostalAddress) {
  const done = await act(() =>
    $fetch(`${base.value}/return-address`, { method: 'PUT', body: address }),
  )
  if (done) changing.value = false
}
const remove = (id: string) =>
  act(() => $fetch(`${base.value}/addresses/${id}`, { method: 'DELETE' }))
</script>

<template>
  <section aria-labelledby="return-heading" class="flex flex-col gap-4">
    <h2 id="return-heading" class="text-2xl text-highlighted">Your return address</h2>
    <p class="text-muted">
      Your own name and address go on the envelope, so it arrives as post from you, and comes back
      to you if it cannot be delivered. It has to be in the United States. If you live somewhere
      else you cannot post a gazette yet: we will not put a company's address on your family's post.
    </p>
    <div v-if="returnAddress && !changing" class="flex flex-col gap-2">
      <p class="text-default">
        <span class="text-highlighted">{{ returnAddress.name }}</span>
        <br />
        {{ addressLines(returnAddress) }}
      </p>
      <div class="flex flex-wrap gap-x-6 gap-y-2">
        <UButton variant="link" color="neutral" class="p-0" @click="changing = true">
          Change your return address
        </UButton>
        <UButton
          variant="link"
          color="neutral"
          class="p-0"
          :disabled="busy"
          @click="remove(returnAddress.id)"
        >
          Remove your return address
        </UButton>
      </div>
    </div>
    <UAlert
      v-if="failure"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :description="failure"
    />
    <PrintAddressForm
      v-if="!returnAddress || changing"
      name-label="Your name"
      submit-label="Save your return address"
      section="return"
      :busy="busy"
      @submit="save"
    />
  </section>
</template>
