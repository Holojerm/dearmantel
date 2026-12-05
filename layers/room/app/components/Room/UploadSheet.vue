<script setup lang="ts">
// Shown to someone in more than one family once they have chosen photos: which
// of their rooms the photos go in. The room they are in starts ticked, with
// whatever they ticked last time on this device. Each room keeps its own copy.
import { ROOM_CAPTION_MAX } from '../../../shared/utils/room-types'

interface Room {
  id: string
  name: string
}

const props = defineProps<{
  /** The room the page is for. */
  here: Room
  /** Every room the person can add to, this one included. */
  rooms: Room[]
  /** How many photos were chosen. */
  count: number
  /** The album being looked at, which only this room has. */
  albumName?: string
}>()
const emit = defineEmits<{ add: [choice: { rooms: Room[]; caption: string }] }>()
const open = defineModel<boolean>('open', { required: true })

const ticked = ref<string[]>([])
const caption = ref('')
watch(open, (isOpen) => {
  if (!isOpen) return
  const kept = new Set([props.here.id, ...rememberedUploadRooms()])
  ticked.value = props.rooms.filter((room) => kept.has(room.id)).map((room) => room.id)
  caption.value = ''
})

const items = computed(() =>
  props.rooms.map((room) => ({
    value: room.id,
    label: room.id === props.here.id ? `${room.name} (this room)` : room.name,
  })),
)
const chosen = computed(() => props.rooms.filter((room) => ticked.value.includes(room.id)))
const one = computed(() => props.count === 1)
const what = computed(() => (one.value ? 'the photo' : `${props.count} photos`))
const albumNote = computed(() => {
  if (!props.albumName || !ticked.value.includes(props.here.id)) return null
  const it = one.value ? 'It goes' : 'They go'
  return chosen.value.length > 1
    ? `${it} in the album ${props.albumName} in ${props.here.name}, and in no album in the other rooms.`
    : `${it} in the album ${props.albumName}.`
})

function add() {
  if (!chosen.value.length) return
  rememberUploadRooms(chosen.value.map((room) => room.id))
  emit('add', { rooms: chosen.value, caption: one.value ? caption.value.trim() : '' })
  open.value = false
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="one ? 'Add a photo' : `Add ${count} photos`"
    description="Choose the rooms. Each room keeps its own copy."
  >
    <template #body>
      <form class="flex flex-col gap-5" @submit.prevent="add">
        <UCheckboxGroup v-model="ticked" legend="Rooms" :items="items" />
        <UFormField
          v-if="one"
          label="Caption"
          name="upload-caption"
          hint="Optional"
          help="It goes with the photo to every room you tick."
        >
          <UInput
            v-model="caption"
            :maxlength="ROOM_CAPTION_MAX"
            size="lg"
            class="w-full"
            autocomplete="off"
          />
        </UFormField>
        <p v-if="albumNote" class="text-sm text-muted">{{ albumNote }}</p>
        <WhoReads v-if="chosen.length">
          Everyone in {{ listRoomNames(chosen.map((room) => room.name)) }} will see
          {{ one ? 'this photo' : 'these photos' }}, and we could read {{ one ? 'it' : 'them' }}.
          Deleting a copy from one room leaves the others.
        </WhoReads>
        <p v-else class="text-sm text-muted">Tick at least one room.</p>
        <UButton type="submit" class="self-start" :disabled="!chosen.length">
          Add {{ what }}
        </UButton>
      </form>
    </template>
  </UModal>
</template>
