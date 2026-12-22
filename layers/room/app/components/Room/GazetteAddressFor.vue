<script setup lang="ts">
// The address a gazette goes to, for someone who pays, or is about to, for
// another member who has not saved one themself. With none on file they type
// it. Once they pay they can correct it, and see the one they typed, until the
// member saves their own (owner, 2026-12-19); from then on this is not shown
// and the member alone sees the address. Someone who posts without paying
// types and corrects one on the same terms, from the posting page.
import { addressLines } from '#layers/print/app/utils/address-lines'
import type { PostalAddress } from '#layers/print/shared/utils/print-types'

import type { TypedGazetteAddress } from '../../../shared/utils/room-gazette-post'

const props = defineProps<{
  familyId: string
  /** `postOnly`: someone with no account, who cannot save one themself. */
  member: { id: string; name: string; postOnly?: boolean }
  /** The address on file, when there is one this person may still correct. */
  typed?: TypedGazetteAddress | null
  /** This person posts without paying, so what they see does not hang on paying. */
  withoutPaying?: boolean
}>()
const emit = defineEmits<{ saved: [] }>()

const busy = ref(false)
const failure = ref<string | null>(null)
const correcting = ref(false)

async function save(address: PostalAddress) {
  busy.value = true
  failure.value = null
  try {
    await $fetch(`/api/print/${props.familyId}/members/${props.member.id}/address`, {
      method: 'POST',
      body: address,
    })
    correcting.value = false
    emit('saved')
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <template v-if="typed">
      <p v-if="typed.address" class="text-default">
        <span class="text-highlighted">{{ typed.address.name }}</span>
        <br />
        {{ addressLines(typed.address) }}
      </p>
      <p v-else class="text-toned">
        Someone else typed this address for {{ member.name }}, so you see only the state it is in.
      </p>
      <UButton
        v-if="!correcting"
        variant="link"
        color="neutral"
        class="self-start p-0"
        @click="correcting = true"
      >
        {{ typed.address ? 'Correct the address' : 'Type another address' }}
      </UButton>
    </template>
    <p v-else class="text-toned">
      {{ member.name }} has no address on file. Add the one the gazette goes to, in the United
      States. The printer checks it with the post office first.
    </p>
    <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />
    <PrintAddressForm
      v-if="!typed || correcting"
      name-label="Their name, as it goes on the envelope"
      :submit-label="`Save ${member.name}'s address`"
      :section="`member-${member.id}`"
      :address="typed?.address"
      :busy="busy"
      @submit="save"
    />
    <WhoReads v-if="member.postOnly">
      Whoever typed this address sees it. They can correct it until somebody pays for a gazette, and
      from then whoever pays can type another. {{ member.name }} has no account, so tell them you
      gave it to us. Everyone else in the family sees the state it is in once a gazette is paid for.
      Lob, the printer, gets it to check it and to post to it.
    </WhoReads>
    <WhoReads v-else>
      {{ member.name }} sees this address and can change it.
      {{ withoutPaying ? 'You' : 'While you pay for their gazette, you' }} see the one you typed and
      can correct it, until {{ member.name }} saves one themself: then only they see it. Everyone
      else in the family sees the state it is in. Lob, the printer, gets it to post the gazette.
    </WhoReads>
  </div>
</template>
