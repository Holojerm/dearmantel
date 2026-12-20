<script setup lang="ts">
// For someone who posts without paying: add the address of a member who has
// none, so the gazette can go to them, and correct one they added until the
// member saves their own. The form, its words and its rule are the ones a
// payer uses (`saveAddressFor`); the server decides who appears here.
import type { PostRecipient } from '../../../shared/utils/print-types'

const props = defineProps<{
  familyId: string
  recipients: PostRecipient[]
}>()
const emit = defineEmits<{ saved: [] }>()

const people = computed(() => props.recipients.filter((person) => person.typing))
/** The member whose form is open. One at a time. */
const opened = ref<string | null>(null)

function toggle(id: string) {
  opened.value = opened.value === id ? null : id
}
function saved() {
  opened.value = null
  emit('saved')
}
</script>

<template>
  <div v-if="people.length" class="flex flex-col gap-3">
    <div v-for="person in people" :key="person.id" class="flex flex-col gap-4">
      <UButton
        variant="link"
        color="neutral"
        class="self-start p-0"
        :aria-expanded="opened === person.id"
        @click="toggle(person.id)"
      >
        {{
          person.typing?.address
            ? `See or correct ${person.name}'s address`
            : `Add ${person.name}'s address`
        }}
      </UButton>
      <RoomGazetteAddressFor
        v-if="opened === person.id"
        :family-id="familyId"
        :member="person"
        :typed="person.typing?.address ? { address: person.typing.address } : null"
        without-paying
        @saved="saved"
      />
    </div>
  </div>
</template>
