<script setup lang="ts">
// One photo in a gazette or almanac, with what was written under it. Tapping
// it opens it large, for reading only: captions and albums change in the
// album, not in the paper. The lead photo spans the page, so it offers the
// full-size file to a sharp phone screen; the others stay small.
import { ROOM_THUMB_EDGE, roomPhotoSrc, type RoomPhoto } from '../../../shared/utils/room-types'

const props = defineProps<{ familyId: string; photo: RoomPhoto; byline: string; lead?: boolean }>()

const open = ref(false)
const thumbWidth = computed(() =>
  Math.round(
    props.photo.width *
      Math.min(1, ROOM_THUMB_EDGE / Math.max(props.photo.width, props.photo.height)),
  ),
)
const srcset = computed(() =>
  props.lead
    ? `${roomPhotoSrc(props.familyId, props.photo.id, 'thumb')} ${thumbWidth.value}w, ${roomPhotoSrc(props.familyId, props.photo.id, 'full')} ${props.photo.width}w`
    : undefined,
)
</script>

<template>
  <figure>
    <button
      type="button"
      class="block w-full rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      :aria-label="photo.caption ? `Open photo: ${photo.caption}` : 'Open photo'"
      @click="open = true"
    >
      <img
        :src="roomPhotoSrc(familyId, photo.id, 'thumb')"
        :srcset="srcset"
        :sizes="lead ? '(min-width: 768px) 768px, 100vw' : undefined"
        :alt="photo.caption ?? ''"
        :width="photo.width"
        :height="photo.height"
        :loading="lead ? 'eager' : 'lazy'"
        class="h-auto rounded-sm border border-default bg-muted"
        :class="lead ? 'mx-auto max-h-[70dvh] w-auto max-w-full' : 'w-full'"
      />
    </button>
    <figcaption class="mt-2" :class="lead ? 'text-sm' : 'text-xs sm:text-sm'">
      <p
        v-if="photo.caption"
        class="font-serif text-default"
        :class="lead ? 'text-lg sm:text-xl' : 'text-sm sm:text-base'"
      >
        {{ photo.caption }}
      </p>
      <p class="text-muted">{{ byline }}</p>
    </figcaption>

    <UModal v-model:open="open" :title="byline" :ui="{ content: 'sm:max-w-3xl' }">
      <template #body>
        <figure class="flex flex-col gap-4">
          <img
            :src="roomPhotoSrc(familyId, photo.id, 'full')"
            :alt="photo.caption ?? ''"
            :width="photo.width"
            :height="photo.height"
            class="max-h-[75dvh] w-full rounded-sm bg-muted object-contain"
          />
          <figcaption v-if="photo.caption" class="font-serif text-lg text-default">
            {{ photo.caption }}
          </figcaption>
        </figure>
      </template>
    </UModal>
  </figure>
</template>
