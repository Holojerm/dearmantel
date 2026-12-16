<script setup lang="ts">
// Choosing what is printed: which photos, in what order, which one leads, and
// what is written under each. It starts as the whole month, oldest first, with
// the album's captions and the day each photo was taken, so leaving it alone
// still makes a gazette. A caption changed here is for these copies only: the
// album keeps its own.
import {
  ROOM_CAPTION_MAX,
  roomPhotoSrc,
  type RoomPhoto,
} from '#layers/room/shared/utils/room-types'

import { gazetteByline, gazetteCaption, gazetteTakenOn } from '../../../shared/utils/gazette-copy'
import type { GazettePhotoEdit, GazettePhotoEdits } from '../../../shared/utils/print-types'

const props = defineProps<{ familyId: string; photos: RoomPhoto[]; leftOut: string[] }>()
/** The photos to print, in order. */
const chosen = defineModel<string[]>('chosen', { required: true })
const leadId = defineModel<string | null>('leadId', { required: true })
/** What is written under each photo in these copies, where it differs from the album. */
const edits = defineModel<GazettePhotoEdits>('edits', { required: true })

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
const caption = (photo: RoomPhoto) => gazetteCaption(photo, edits.value[photo.id])
const byline = (photo: RoomPhoto) => gazetteByline(photo, edits.value[photo.id])
const label = (photo: RoomPhoto) => caption(photo) ?? `Photo by ${byline(photo)}`

// One photo's words open at a time, so the list stays a list.
const editing = ref<string | null>(null)
const edited = (id: string) => !!edits.value[id]

/** Changes one part of a photo's edit; a part set back to the album's is dropped. */
function change(photo: RoomPhoto, part: Partial<GazettePhotoEdit>) {
  const next: GazettePhotoEdit = { ...edits.value[photo.id], ...part }
  if (next.caption !== undefined && next.caption.trim() === (photo.caption ?? '')) {
    delete next.caption
  }
  if (next.takenOn !== undefined && next.takenOn === photo.takenOn) delete next.takenOn
  if (next.showName === true) delete next.showName
  const all = { ...edits.value }
  if (Object.keys(next).length) all[photo.id] = next
  else delete all[photo.id]
  edits.value = all
}
function reset(id: string) {
  const all = { ...edits.value }
  delete all[id]
  edits.value = all
}

/** The day in the date field: the one printed, or the day it was added. */
const dayValue = (photo: RoomPhoto) =>
  gazetteTakenOn(photo, edits.value[photo.id]) ?? photo.createdAt.slice(0, 10)
const setDay = (photo: RoomPhoto, value: string) =>
  // Cleared, it prints the day the photo was added.
  change(photo, { takenOn: value === photo.createdAt.slice(0, 10) || !value ? null : value })
const today = new Date().toISOString().slice(0, 10)
</script>

<template>
  <ol class="flex flex-col divide-y divide-default">
    <li v-for="(photo, index) in listed" :key="photo.id" class="flex gap-4 py-4">
      <img
        :src="roomPhotoSrc(familyId, photo.id, 'thumb')"
        :alt="caption(photo) ?? ''"
        :width="photo.width"
        :height="photo.height"
        loading="lazy"
        class="h-20 w-20 flex-none rounded-sm border border-default bg-muted object-cover sm:h-24 sm:w-24"
        :class="{ 'opacity-40': !printed(photo.id) }"
      />
      <div class="flex min-w-0 flex-1 flex-col gap-2">
        <div>
          <p v-if="caption(photo)" class="font-serif text-default">{{ caption(photo) }}</p>
          <p class="text-sm text-muted">{{ byline(photo) }}</p>
          <p v-if="edited(photo.id)" class="text-sm text-muted">Changed for these copies.</p>
        </div>
        <div
          v-if="editing === photo.id"
          class="flex flex-col gap-4 rounded-sm border border-default p-4"
        >
          <UFormField
            label="Caption in these copies"
            :name="`caption-${photo.id}`"
            :help="`The album keeps its own. Up to ${ROOM_CAPTION_MAX} characters.`"
          >
            <UTextarea
              :model-value="caption(photo) ?? ''"
              :maxlength="ROOM_CAPTION_MAX"
              :rows="2"
              autoresize
              class="w-full"
              @update:model-value="change(photo, { caption: String($event ?? '') })"
            />
          </UFormField>
          <UFormField
            label="Day under the photo"
            :name="`day-${photo.id}`"
            :help="
              photo.takenOn
                ? 'The day the camera recorded. Clear it to print the day it was added.'
                : 'The camera recorded no day, so it is the day it was added.'
            "
          >
            <UInput
              type="date"
              :model-value="dayValue(photo)"
              :max="today"
              min="1900-01-01"
              @update:model-value="setDay(photo, String($event ?? ''))"
            />
          </UFormField>
          <UCheckbox
            :model-value="edits[photo.id]?.showName !== false"
            :label="`Print who added it${photo.uploaderName ? ` (${photo.uploaderName})` : ''}`"
            @update:model-value="change(photo, { showName: $event === true })"
          />
          <div class="flex flex-wrap items-center gap-4">
            <UButton size="sm" @click="editing = null">Done</UButton>
            <UButton
              v-if="edited(photo.id)"
              size="sm"
              variant="link"
              color="neutral"
              class="p-0"
              @click="reset(photo.id)"
            >
              Use the album's
            </UButton>
          </div>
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
          <UButton
            v-if="printed(photo.id) && editing !== photo.id"
            variant="link"
            color="neutral"
            class="p-0"
            :aria-label="`Change what is written under it: ${label(photo)}`"
            @click="editing = photo.id"
          >
            Change the caption
          </UButton>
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
