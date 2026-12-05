<script setup lang="ts">
// What became of each chosen photo. A photo sent to several rooms says which
// rooms have it and, by name, which did not take it and why.
import type { RoomUploadItem } from '../../composables/useRoomUpload'

defineProps<{ items: RoomUploadItem[]; busy?: boolean }>()
defineEmits<{ clear: []; retry: [key: string] }>()

// `partly`: some of the ticked rooms have the photo and some refused it.
type State = RoomUploadItem['status'] | 'partly'
const LABEL: Record<State, string> = {
  waiting: 'Waiting',
  uploading: 'Uploading',
  done: 'Added',
  failed: 'Failed',
  partly: 'Not in every room',
}
const COLOR = {
  waiting: 'neutral',
  uploading: 'primary',
  done: 'success',
  failed: 'error',
  partly: 'warning',
} as const
const state = (item: RoomUploadItem): State =>
  item.status === 'failed' && item.rooms.some((room) => room.status === 'done')
    ? 'partly'
    : item.status

const several = (item: RoomUploadItem) => item.rooms.length > 1
const inRooms = (item: RoomUploadItem) =>
  listRoomNames(item.rooms.filter((room) => room.status === 'done').map((room) => room.name))
const refused = (item: RoomUploadItem) => item.rooms.filter((room) => room.status === 'failed')
/** One room: its refusal is the photo's, said as it always was. */
const failure = (item: RoomUploadItem) =>
  item.error ?? (several(item) ? undefined : item.rooms[0]?.error)
</script>

<template>
  <section v-if="items.length" aria-label="Uploads" class="rounded-md border border-default p-4">
    <ul class="flex flex-col gap-2" aria-live="polite">
      <li v-for="item in items" :key="item.key" class="flex flex-col gap-1">
        <div class="flex items-center gap-3">
          <span class="min-w-0 flex-1 truncate text-sm text-default">{{ item.name }}</span>
          <span v-if="failure(item)" class="text-sm text-error">{{ failure(item) }}</span>
          <UButton
            v-if="item.status === 'failed' && item.canRetry"
            color="neutral"
            variant="outline"
            size="xs"
            class="min-touch"
            :disabled="busy"
            :aria-label="`Try ${item.name} again`"
            @click="$emit('retry', item.key)"
          >
            Try again
          </UButton>
          <UBadge :color="COLOR[state(item)]" variant="subtle">{{ LABEL[state(item)] }}</UBadge>
        </div>
        <template v-if="several(item) && !item.error">
          <p v-if="inRooms(item)" class="text-sm text-muted">In {{ inRooms(item) }}.</p>
          <p v-for="room in refused(item)" :key="room.id" class="text-sm text-error">
            Not in {{ room.name }}: {{ room.error }}
          </p>
        </template>
      </li>
    </ul>
    <UButton
      color="neutral"
      variant="ghost"
      size="sm"
      class="min-touch mt-3"
      @click="$emit('clear')"
    >
      Clear finished
    </UButton>
  </section>
</template>
