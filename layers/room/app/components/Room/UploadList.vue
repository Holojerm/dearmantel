<script setup lang="ts">
// What became of each chosen photo. A photo sent to several rooms says which
// rooms have it and, by name, which did not take it and why. With quick
// upload each photo also shows its small copy and a caption box, so the
// captions are written in one pass while the photos go up.
import type { RoomUploadItem } from '../../composables/useRoomUpload'
import { ROOM_CAPTION_MAX } from '../../../shared/utils/room-types'

defineProps<{ items: RoomUploadItem[]; busy?: boolean; quick?: boolean }>()
defineEmits<{
  clear: []
  retry: [key: string]
  caption: [key: string, caption: string]
  saveCaption: [key: string]
}>()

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
const CAPTION_NOTE = {
  saving: 'Saving the caption.',
  saved: 'Caption saved.',
  failed: 'The caption was not saved. Change it to try again.',
} as const
</script>

<template>
  <section v-if="items.length" aria-label="Uploads" class="rounded-md border border-default p-4">
    <p v-if="quick" class="mb-3 text-sm text-muted">
      Write a caption beside any photo while they go up. Each one saves when you move on.
    </p>
    <ul class="flex flex-col" :class="quick ? 'gap-4' : 'gap-2'" aria-live="polite">
      <li v-for="item in items" :key="item.key" class="flex gap-3">
        <template v-if="quick">
          <img
            v-if="item.preview"
            :src="item.preview"
            alt=""
            class="size-16 shrink-0 rounded-sm object-cover ring-1 ring-default"
          />
          <div v-else class="size-16 shrink-0 rounded-sm bg-muted ring-1 ring-default" />
        </template>
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="flex items-center gap-3">
            <span class="min-w-0 flex-1 truncate text-sm text-default">{{ item.name }}</span>
            <span v-if="failure(item)" class="text-sm text-error">{{ failure(item) }}</span>
            <UButton
              v-if="item.status === 'failed' && item.canRetry"
              color="neutral"
              variant="outline"
              size="xs"
              class="min-touch"
              :disabled="busy && !quick"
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
          <template v-if="quick && item.canRetry">
            <!-- 16px text: iPhone Safari zooms the page into any smaller field. -->
            <UInput
              :model-value="item.caption"
              :maxlength="ROOM_CAPTION_MAX"
              :aria-label="`Caption for ${item.name}`"
              placeholder="Caption, if you like"
              autocomplete="off"
              enterkeyhint="next"
              size="lg"
              class="w-full"
              :ui="{ base: 'text-base' }"
              @update:model-value="(value) => $emit('caption', item.key, String(value ?? ''))"
              @change="$emit('saveCaption', item.key)"
            />
            <p
              v-if="item.captionState"
              class="text-sm"
              :class="item.captionState === 'failed' ? 'text-error' : 'text-muted'"
            >
              {{ CAPTION_NOTE[item.captionState] }}
            </p>
          </template>
        </div>
      </li>
    </ul>
    <UButton
      color="neutral"
      variant="ghost"
      size="sm"
      class="min-touch mt-3"
      @click="$emit('clear')"
    >
      {{ quick ? 'Done' : 'Clear finished' }}
    </UButton>
  </section>
</template>
