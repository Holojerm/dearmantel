<script setup lang="ts">
// The address a gazette goes to, typed by someone about to pay for another
// member who has none on file (owner, 2026-12-05). Once saved it is that
// member's own: they see it and can change it, and whoever typed it cannot
// see it again, only its state.
import type { PostalAddress } from '#layers/print/shared/utils/print-types'

const props = defineProps<{ familyId: string; member: { id: string; name: string } }>()
const emit = defineEmits<{ saved: [] }>()

const busy = ref(false)
const failure = ref<string | null>(null)

async function save(address: PostalAddress) {
  busy.value = true
  failure.value = null
  try {
    await $fetch(`/api/print/${props.familyId}/members/${props.member.id}/address`, {
      method: 'POST',
      body: address,
    })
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
    <p class="text-toned">
      {{ member.name }} has no address on file. Add the one the gazette goes to, in the United
      States. The printer checks it with the post office first.
    </p>
    <WhoReads>
      Once it is saved it is {{ member.name }}'s own address: they see it and can change it, and you
      cannot. You, and everyone else in the family, see only the state it is in. Lob, the printer,
      gets it to post the gazette.
    </WhoReads>
    <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />
    <PrintAddressForm
      name-label="Their name, as it goes on the envelope"
      :submit-label="`Save ${member.name}'s address`"
      :section="`member-${member.id}`"
      :busy="busy"
      @submit="save"
    />
  </div>
</template>
