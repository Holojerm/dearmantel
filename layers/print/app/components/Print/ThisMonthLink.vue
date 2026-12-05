<script setup lang="ts">
// The way to post this month's gazette before the month is over, from the
// page that lists the finished ones. Shown only to someone who may post.
import { roomIssueLabel } from '#layers/room/shared/utils/room-issue'

import type { MayPostView } from '../../../shared/utils/print-types'

const props = defineProps<{ familyId: string }>()

const { data } = useLazyFetch<MayPostView>(`/api/print/${props.familyId}/may-post`, {
  server: false,
})
const thisMonth = computed(() => data.value?.postable[0])
</script>

<template>
  <p v-if="data?.allowed && thisMonth" class="text-toned">
    <ULink
      :to="`/room/${familyId}/post/${thisMonth}`"
      class="text-highlighted underline underline-offset-4"
    >
      Post this month's gazette on paper</ULink
    >: {{ roomIssueLabel(thisMonth) }} as it stands, without waiting for the month to end.
  </p>
</template>
