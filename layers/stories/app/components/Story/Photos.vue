<script setup lang="ts">
// Choosing photographs from the family room for a page of the book.
import { roomPhotoSrc, type RoomPhoto } from '#layers/room/shared/utils/room-types'

const props = defineProps<{ familyId: string; title: string; max: number }>()
const open = defineModel<boolean>('open', { required: true })
const chosen = defineModel<string[]>({ required: true })

const photos = ref<RoomPhoto[]>([])
const cursor = ref<string | null>(null)
const { busy, failure, run } = useInlineAction()
const more = () =>
  run(async () => {
    const next = await $fetch<{ photos: RoomPhoto[]; nextCursor: string | null }>(
      `/api/room/${props.familyId}/photos`,
      { query: cursor.value ? { cursor: cursor.value } : {} },
    )
    photos.value.push(...next.photos)
    cursor.value = next.nextCursor
  })
watch(open, (now) => {
  if (now && !photos.value.length) void more()
})
const has = (id: string) => chosen.value.includes(id)
function press(id: string) {
  if (has(id)) chosen.value = chosen.value.filter((one) => one !== id)
  else if (props.max === 1) chosen.value = [id]
  else if (chosen.value.length < props.max) chosen.value = [...chosen.value, id]
}
const label = (photo: RoomPhoto) =>
  photo.caption || `A photo ${photo.uploaderName ? `${photo.uploaderName} added` : 'from the room'}`
</script>

<template>
  <UModal
    v-model:open="open"
    :title="title"
    :description="max === 1 ? 'Choose one from the room.' : `Choose up to ${max} from the room.`"
    :ui="{ content: 'sm:max-w-2xl' }"
  >
    <template #body>
      <FailureAlert :message="failure" />
      <p v-if="!photos.length && !busy" class="text-muted">There are no photos in this room yet.</p>
      <ul class="grid grid-cols-3 gap-2 sm:grid-cols-4">
        <li v-for="photo in photos" :key="photo.id">
          <button
            type="button"
            :aria-pressed="has(photo.id)"
            class="relative block aspect-square w-full cursor-pointer overflow-hidden rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            @click="press(photo.id)"
          >
            <img
              :src="roomPhotoSrc(familyId, photo.id, 'thumb')"
              :alt="label(photo)"
              loading="lazy"
              class="size-full object-cover"
            />
            <span
              v-if="has(photo.id)"
              class="absolute inset-x-0 bottom-0 bg-elevated py-1 text-sm text-highlighted"
            >
              Chosen
            </span>
          </button>
        </li>
      </ul>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-between gap-3">
        <UButton @click="open = false">Use these</UButton>
        <UButton v-if="cursor" color="neutral" variant="outline" :loading="busy" @click="more">
          Show older ones
        </UButton>
      </div>
    </template>
  </UModal>
</template>
