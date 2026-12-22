<script setup lang="ts">
// A person's own postal address: one each, whichever family. A gazette paid
// for them is posted to it, and one they post names it as where it came from.
// Until they save one themself, whoever pays for their gazette can have typed
// it, and sees and corrects that one; anyone else is told the state.
import type { PostalAddress, SavedAddress } from '../../../shared/utils/print-types'
import { addressLines } from '../../utils/address-lines'

const props = defineProps<{
  familyId: string
  address: SavedAddress | null
  /** Changes when the section is for the envelope's return address. */
  heading?: string
  /** The id of a heading the page already has: then this brings none of its own. */
  headedBy?: string
}>()
const emit = defineEmits<{ changed: [] }>()

const busy = ref(false)
const failure = ref<string | null>(null)
const changing = ref(false)
const ownHeading = useId()

async function act(request: () => Promise<unknown>) {
  busy.value = true
  failure.value = null
  try {
    await request()
    changing.value = false
    emit('changed')
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
  } finally {
    busy.value = false
  }
}
const save = (address: PostalAddress) =>
  act(() => $fetch(`/api/print/${props.familyId}/address`, { method: 'PUT', body: address }))
const remove = (id: string) =>
  act(() => $fetch(`/api/print/${props.familyId}/addresses/${id}`, { method: 'DELETE' }))
</script>

<template>
  <section :aria-labelledby="headedBy ?? ownHeading" class="flex flex-col gap-4">
    <h2 v-if="!headedBy" :id="ownHeading" class="text-2xl text-highlighted">
      {{ heading ?? 'Your address' }}
    </h2>
    <slot />
    <div v-if="address && !changing" class="flex flex-col gap-2">
      <p class="text-default">
        <span class="text-highlighted">{{ address.name }}</span>
        <br />
        {{ addressLines(address) }}
      </p>
      <p v-if="address.typedForThem" class="text-toned">
        Someone in your family typed this for you. Whoever pays for your gazette can correct it
        until you save it yourself.
      </p>
      <UButton
        v-if="address.typedForThem"
        class="self-start"
        color="neutral"
        variant="outline"
        :loading="busy"
        @click="save(address)"
      >
        Save it as your address
      </UButton>
      <div class="flex flex-wrap gap-x-6 gap-y-2">
        <UButton variant="link" color="neutral" class="p-0" @click="changing = true">
          Change your address
        </UButton>
        <UButton
          variant="link"
          color="neutral"
          class="p-0"
          :disabled="busy"
          @click="remove(address.id)"
        >
          Remove your address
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
      v-if="!address || changing"
      name-label="Your name"
      submit-label="Save your address"
      section="own"
      :address="address"
      :busy="busy"
      @submit="save"
    />
    <WhoReads>
      <template v-if="address?.typedForThem">
        You see this address, and so does whoever typed it, while they pay for your gazette or can
        post one without paying. Once you save it, only you do.
      </template>
      <template v-else>Only you see your address.</template>
      Everyone else in the family sees the state it is in. Lob, the printer, gets it to post a
      gazette to you, or with one you post.
    </WhoReads>
  </section>
</template>
