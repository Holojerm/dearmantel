<script setup lang="ts">
// The one step that puts a gazette on paper. It names who gets it, who it
// says it is from and who prints it, so nobody posts by pressing twice. Who
// gets it is a name and a state: their address is theirs to see.
import { gazetteAddressNote } from '#layers/room/shared/utils/room-gazette-post'

import type { PostRecipient } from '../../../shared/utils/print-types'

defineProps<{
  /** "November 2026" */
  label: string
  pages: string
  recipient: PostRecipient
  returnName: string
  /** The printer has a test key: it makes a proof and stops there. */
  test: boolean
  busy?: boolean
}>()
const emit = defineEmits<{ post: [] }>()
const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <UModal
    v-model:open="open"
    title="Print and post this gazette"
    description="This is the step that puts it on paper."
  >
    <template #body>
      <div class="flex flex-col gap-4">
        <p class="text-default">
          The {{ label }} gazette, {{ pages }}, will be printed and posted First Class to:
        </p>
        <p class="rounded-md border border-default p-3 text-default">
          <span class="text-highlighted">{{ recipient.name }}</span>,
          {{ gazetteAddressNote(recipient.addressState) }}
        </p>
        <p class="text-sm text-muted">
          It goes to the address they have on file now. The envelope names {{ returnName }} as who
          sent it. Lob, a printing company in the United States, receives the gazette and both
          addresses. Once it is printed it cannot be changed or called back.
        </p>
        <p v-if="test" class="text-sm text-muted">
          The printer is in test mode, so this time it makes its own proof and stops there.
        </p>
        <div class="flex flex-wrap gap-3">
          <UButton :loading="busy" @click="emit('post')">Print and post it</UButton>
          <UButton variant="ghost" color="neutral" @click="open = false">Not yet</UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
