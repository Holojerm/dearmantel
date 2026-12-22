<script setup lang="ts">
// One photo from the family room for the note, or none. A few at a time, the
// latest first, as radio buttons: one choice, by keyboard or thumb.
import { roomPhotoSrc, type RoomPhoto } from '#layers/room/shared/utils/room-types'

const props = defineProps<{ familyId: string }>()
const chosen = defineModel<string | null>({ required: true })

const photos = ref<RoomPhoto[]>([])
const cursor = ref<string | null>(null)
const { busy, failure, run } = useInlineAction()
const loaded = ref(false)
const group = useId()

const more = () =>
  run(async () => {
    const page = await $fetch<{ photos: RoomPhoto[]; nextCursor: string | null }>(
      `/api/room/${props.familyId}/photos`,
      { query: cursor.value ? { cursor: cursor.value } : {} },
    )
    photos.value.push(...page.photos)
    cursor.value = page.nextCursor
    loaded.value = true
  }, 'The photos did not load. Try again.')
onMounted(more)

const label = (photo: RoomPhoto, index: number) => photo.caption || `Photo ${index + 1}, no caption`
</script>

<template>
  <fieldset class="flex flex-col gap-3">
    <legend class="mb-2 font-medium text-default">A photo from the family room, if you like</legend>
    <label class="flex min-h-11 items-center gap-2 text-default">
      <input
        v-model="chosen"
        type="radio"
        :name="group"
        :value="null"
        class="size-4 accent-primary"
      />
      No photo
    </label>
    <p v-if="loaded && !photos.length" class="text-sm text-muted">
      There are no photos in the room.
    </p>
    <div v-if="photos.length" class="grid grid-cols-3 gap-3 sm:grid-cols-4">
      <label
        v-for="(photo, index) in photos"
        :key="photo.id"
        class="relative block cursor-pointer rounded-sm outline-offset-2 has-focus-visible:outline-2 has-focus-visible:outline-primary"
        :class="chosen === photo.id ? 'ring-2 ring-primary ring-offset-2 ring-offset-default' : ''"
      >
        <input
          v-model="chosen"
          type="radio"
          :name="group"
          :value="photo.id"
          class="sr-only"
          :aria-label="label(photo, index)"
        />
        <img
          :src="roomPhotoSrc(familyId, photo.id, 'thumb')"
          alt=""
          loading="lazy"
          class="aspect-square w-full rounded-sm border border-default bg-muted object-cover"
        />
        <span
          v-if="chosen === photo.id"
          class="absolute inset-x-0 bottom-0 rounded-b-sm bg-inverted px-2 py-1 text-center text-xs text-inverted"
        >
          Chosen
        </span>
      </label>
    </div>
    <FailureAlert :message="failure" />
    <UButton
      v-if="cursor || failure"
      color="neutral"
      variant="outline"
      class="self-start"
      :loading="busy"
      @click="more"
    >
      {{ failure ? 'Try again' : 'Older photos' }}
    </UButton>
  </fieldset>
</template>
