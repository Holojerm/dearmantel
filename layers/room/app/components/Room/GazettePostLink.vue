<script setup lang="ts">
// The way from the gazette to the printed one. Shown only when it is for sale
// here, or when this person already pays for a household.
import type { GazettePost } from '../../../shared/utils/room-gazette-post'

const props = defineProps<{ familyId: string }>()
const { data } = await useFetch<GazettePost>(`/api/room/${props.familyId}/post`)
const shown = computed(() => Boolean(data.value?.available || data.value?.mine.length))
</script>

<template>
  <p v-if="shown" class="text-toned">
    <ULink
      :to="`/room/${familyId}/gazette/post`"
      class="text-highlighted underline underline-offset-4"
    >
      The gazette by post</ULink
    >: each month's gazette, printed and posted to a household.
  </p>
</template>
