<script setup lang="ts">
// A letter's photo while it is being written: the picture, its description
// and taking it off. The desk and a guest's letter each say what removing does.
import { PHOTO_ALT_MAX } from '../../../shared/utils/letter-photo'

defineProps<{
  /** Null when the letter has a photo this device could not open. */
  url: string | null
  alt: string
  width: number
  height: number
  removing?: boolean
}>()
const emit = defineEmits<{ describe: [alt: string]; remove: [] }>()
</script>

<template>
  <img
    v-if="url"
    :src="url"
    :alt="alt || 'The photo for this letter'"
    :width="width"
    :height="height"
    class="h-auto max-h-80 w-auto self-start rounded-sm border border-default"
  />
  <p v-else class="text-sm text-muted">
    This letter has a photo, which could not be opened on this device.
  </p>
  <UFormField
    label="Describe the photo"
    name="photo-alt"
    help="For a reader who cannot see it. It is encrypted with the letter."
  >
    <UInput
      :model-value="alt"
      :maxlength="PHOTO_ALT_MAX"
      class="w-full"
      @update:model-value="(value) => emit('describe', String(value))"
    />
  </UFormField>
  <UButton
    variant="ghost"
    color="neutral"
    icon="i-lucide-x"
    class="self-start"
    :loading="removing"
    @click="emit('remove')"
  >
    Remove the photo
  </UButton>
</template>
