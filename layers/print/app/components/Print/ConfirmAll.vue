<script setup lang="ts">
// The one step that puts several rooms' gazettes on paper. It names every
// room that goes and who gets it, and every room that does not and why, so
// nothing is posted that was not read. Who gets it is a name and a state:
// their address is theirs to see.
import { gazetteAddressNote } from '#layers/room/shared/utils/room-gazette-post'

import type { PostRecipient } from '../../../shared/utils/print-types'

defineProps<{
  /** "November 2026" */
  label: string
  going: { id: string; name: string; pages: string; recipient: PostRecipient }[]
  /** Rooms with a proof that has not been opened: they stay behind. */
  unread: string[]
  returnName: string
  /** The printer has a test key: it makes a proof and stops there. */
  test: boolean
}>()
const emit = defineEmits<{ post: [] }>()
const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <UModal
    v-model:open="open"
    title="Print and post these gazettes"
    description="This is the step that puts them on paper."
  >
    <template #body>
      <div class="flex flex-col gap-4">
        <p class="text-default">
          The {{ label }} gazette of each of these rooms will be printed and posted First Class:
        </p>
        <ul class="flex flex-col gap-3">
          <li
            v-for="room in going"
            :key="room.id"
            class="rounded-md border border-default p-3 text-default"
          >
            <span class="text-highlighted">{{ room.name }}</span>, {{ room.pages }}, to
            {{ room.recipient.name }}, {{ gazetteAddressNote(room.recipient.addressState) }}
          </li>
        </ul>
        <p v-if="unread.length" class="text-default">
          Not posted this time, because its proof has not been opened: {{ unread.join(', ') }}.
        </p>
        <p class="text-sm text-muted">
          Each goes to the address its reader has on file now, and each envelope names
          {{ returnName }} as who sent it. Lob, a printing company in the United States, receives
          each gazette and the addresses. Once a gazette is printed it cannot be changed or called
          back.
        </p>
        <p v-if="test" class="text-sm text-muted">
          The printer is in test mode, so this time it makes its own proofs and stops there.
        </p>
        <div class="flex flex-wrap gap-3">
          <UButton @click="emit('post')">
            {{ going.length === 1 ? 'Print and post it' : 'Print and post them' }}
          </UButton>
          <UButton variant="ghost" color="neutral" @click="open = false">Not yet</UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
