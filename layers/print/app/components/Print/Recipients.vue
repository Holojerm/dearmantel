<script setup lang="ts">
// Who one room's gazette goes to: a member of the family, by name and the
// state their address is in. It is posted to their own address, which nobody
// else is shown; someone with none on file cannot be chosen until they have one.
import { gazetteAddressNote } from '#layers/room/shared/utils/room-gazette-post'

import type { PostRecipient } from '../../../shared/utils/print-types'

const props = defineProps<{
  familyId: string
  recipients: PostRecipient[]
  /** Under a room's own heading, on the page that posts for every room. */
  sub?: boolean
}>()
const recipientId = defineModel<string | null>('recipientId', { required: true })

const headingId = useId()
const choices = computed(() =>
  props.recipients.map((person) => ({
    value: person.id,
    label: person.name,
    description: gazetteAddressNote(person.addressState),
    disabled: !person.addressState,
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
      Who it goes to
    </component>
    <p v-if="!recipients.length" class="text-muted">
      Nobody in the family has the gazette by post paid for them yet.
    </p>
    <template v-else>
      <p class="text-muted">
        It is posted to their own address. Someone with no address on file adds one on
        <ULink :to="`/room/${familyId}/gazette/post`" class="underline underline-offset-4"
          >the gazette by post page</ULink
        >, and it can go to them once they have.
      </p>
      <URadioGroup
        :model-value="recipientId ?? undefined"
        :items="choices"
        legend="Post it to"
        @update:model-value="recipientId = String($event)"
      />
    </template>
  </component>
</template>
