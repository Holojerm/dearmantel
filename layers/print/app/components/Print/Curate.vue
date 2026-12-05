<script setup lang="ts">
// Choosing what is printed: which photos, in what order, and which one leads.
// It starts as the whole month, oldest first, so leaving it alone still makes
// a gazette. Captions are the room's: they change in the album, not here.
import { roomPhotoSrc, type RoomPhoto } from '#layers/room/shared/utils/room-types'

import { gazetteByline } from '../../../shared/utils/gazette-copy'

const props = defineProps<{ familyId: string; photos: RoomPhoto[]; leftOut: string[] }>()
/** The photos to print, in order. */
const chosen = defineModel<string[]>('chosen', { required: true })
const leadId = defineModel<string | null>('leadId', { required: true })

// Every photo of the month in the order shown; `chosen` is the ticked ones.
const order = ref(props.photos.map((photo) => photo.id))
const byId = computed(() => new Map(props.photos.map((photo) => [photo.id, photo])))
const listed = computed(() =>
  order.value.map((id) => byId.value.get(id)).filter((photo) => !!photo),
)
const printed = (id: string) => chosen.value.includes(id)
const lead = computed(() =>
  leadId.value && printed(leadId.value) ? leadId.value : chosen.value[0],
)

const sync = (ids: Set<string>) => {
  chosen.value = order.value.filter((id) => ids.has(id))
}
function toggle(id: string, on: boolean) {
  const ids = new Set(chosen.value)
  if (on) ids.add(id)
  else ids.delete(id)
  sync(ids)
}
function move(index: number, by: -1 | 1) {
  const next = [...order.value]
  const [id] = next.splice(index, 1)
  next.splice(index + by, 0, id!)
  order.value = next
  sync(new Set(chosen.value))
}
const label = (photo: RoomPhoto) => photo.caption ?? `Photo by ${gazetteByline(photo)}`
</script>

<template>
  <ol class="flex flex-col divide-y divide-default">
    <li v-for="(photo, index) in listed" :key="photo.id" class="flex gap-4 py-4">
      <img
        :src="roomPhotoSrc(familyId, photo.id, 'thumb')"
        :alt="photo.caption ?? ''"
        :width="photo.width"
        :height="photo.height"
        loading="lazy"
        class="h-20 w-20 flex-none rounded-sm border border-default bg-muted object-cover sm:h-24 sm:w-24"
        :class="{ 'opacity-40': !printed(photo.id) }"
      />
      <div class="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <p v-if="photo.caption" class="font-serif text-default">{{ photo.caption }}</p>
          <p class="text-sm text-muted">{{ gazetteByline(photo) }}</p>
        </div>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
          <UCheckbox
            :model-value="printed(photo.id)"
            label="Print it"
            :aria-label="`Print it: ${label(photo)}`"
            @update:model-value="toggle(photo.id, $event === true)"
          />
          <template v-if="printed(photo.id)">
            <span v-if="lead === photo.id" class="text-sm text-highlighted"
              >Leads the front page</span
            >
            <UButton
              v-else
              variant="link"
              color="neutral"
              class="p-0"
              :aria-label="`Put it on the front page: ${label(photo)}`"
              @click="leadId = photo.id"
            >
              Put it on the front page
            </UButton>
          </template>
          <p v-if="leftOut.includes(photo.id)" class="text-sm text-muted">Does not fit</p>
        </div>
      </div>
      <div class="flex flex-none flex-col gap-1">
        <UButton
          icon="i-lucide-arrow-up"
          variant="ghost"
          color="neutral"
          class="min-touch justify-center"
          :disabled="index === 0"
          :aria-label="`Move earlier: ${label(photo)}`"
          @click="move(index, -1)"
        />
        <UButton
          icon="i-lucide-arrow-down"
          variant="ghost"
          color="neutral"
          class="min-touch justify-center"
          :disabled="index === listed.length - 1"
          :aria-label="`Move later: ${label(photo)}`"
          @click="move(index, 1)"
        />
      </div>
    </li>
  </ol>
</template>
