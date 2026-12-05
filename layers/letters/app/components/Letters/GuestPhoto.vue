<script setup lang="ts">
// The one photo a guest's letter may carry. It is redrawn smaller here and
// held on this device until the letter is sent: a guest has no draft on the
// server, so nothing is uploaded before then.
export interface HeldPhoto {
  image: ArrayBuffer
  width: number
  height: number
  url: string
  alt: string
}

const photo = defineModel<HeldPhoto | null>({ default: null })
const busy = ref(false)
const failure = ref<string | null>(null)

async function choose(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  busy.value = true
  failure.value = null
  try {
    const prepared = await preparePhoto(file)
    const url = prepared ? await photoDataUrl(prepared.image) : null
    if (!prepared || !url) {
      failure.value = 'That file could not be read as a picture. Try a JPEG or a PNG.'
      return
    }
    photo.value = { ...prepared, url, alt: '' }
  } finally {
    busy.value = false
    input.value = ''
  }
}

const describe = (alt: string) => {
  if (photo.value) photo.value = { ...photo.value, alt }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <FailureAlert :message="failure" />

    <LetterPhotoPreview
      v-if="photo"
      :url="photo.url"
      :alt="photo.alt"
      :width="photo.width"
      :height="photo.height"
      @describe="describe"
      @remove="photo = null"
    />

    <UFormField
      v-else
      label="Add a photo"
      name="photo"
      help="One photo. It is made smaller here and encrypted with the letter when you send it."
    >
      <UInput
        type="file"
        accept="image/*"
        size="lg"
        class="w-full"
        :disabled="busy"
        @change="choose"
      />
      <p v-if="busy" class="mt-2 text-sm text-muted" role="status">Preparing the photo…</p>
    </UFormField>
  </div>
</template>
