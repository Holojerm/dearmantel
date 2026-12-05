<script setup lang="ts">
// The one photo a letter may carry, while it is being written. The picture is
// resized and encrypted here before anything is sent.
import type { LetterPhoto } from '../../../shared/utils/letter-photo'

const props = defineProps<{
  letterId: string
  /** The letter's content key, which never leaves this device unwrapped. */
  contentKey: () => Uint8Array<ArrayBuffer> | null
  /** Makes sure the draft exists on the server, since a photo belongs to one. */
  ensureDraft: () => Promise<boolean>
  /** Set when the letter is written as a child's mantel. */
  mantelId?: string
}>()
const photo = defineModel<LetterPhoto | undefined>('photo')
const url = defineModel<string | null>('url', { default: null })

const busy = ref(false)
const failure = ref<string | null>(null)

const REASONS = {
  unreadable: 'That file could not be read as a picture. Try a JPEG or a PNG.',
  'too-large': 'That photo is too large to send.',
  failed: 'The photo was not saved. Check your connection and try again.',
} as const

async function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  const key = props.contentKey()
  if (!file || !key) return
  busy.value = true
  failure.value = null
  try {
    if (!(await props.ensureDraft())) {
      failure.value = REASONS.failed
      return
    }
    const result = await uploadLetterPhoto(key, props.letterId, file, props.mantelId)
    if (!result.ok) {
      failure.value = REASONS[result.reason]
      return
    }
    url.value = result.url
    photo.value = result.photo
  } finally {
    busy.value = false
    input.value = ''
  }
}

async function remove() {
  busy.value = true
  failure.value = null
  try {
    if (!(await removeLetterPhoto(props.letterId, props.mantelId))) {
      failure.value = 'The photo was not removed. Try again.'
      return
    }
    photo.value = undefined
    url.value = null
  } finally {
    busy.value = false
  }
}

const describe = (alt: string) => {
  if (photo.value) photo.value = { ...photo.value, alt }
}
</script>

<template>
  <div class="ph-no-capture flex flex-col gap-3">
    <FailureAlert :message="failure" />

    <LetterPhotoPreview
      v-if="photo"
      :url="url"
      :alt="photo.alt"
      :width="photo.width"
      :height="photo.height"
      :removing="busy"
      @describe="describe"
      @remove="remove"
    />

    <UFormField
      v-else
      label="Add a photo"
      name="photo"
      help="One photo. It is made smaller and encrypted on this device before it is saved."
    >
      <UInput
        type="file"
        accept="image/*"
        size="lg"
        class="w-full"
        :disabled="busy"
        @change="choose"
      />
      <p v-if="busy" class="mt-2 text-sm text-muted" role="status">Encrypting the photo…</p>
    </UFormField>
  </div>
</template>
