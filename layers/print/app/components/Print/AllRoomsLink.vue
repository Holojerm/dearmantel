<script setup lang="ts">
// The way to the page that posts a month's gazette for every room at once,
// shown only to someone who may post from two rooms or more. It asks after
// the page has loaded, so the page it sits on never waits for it.
import type { PostRoomsView } from '../../../shared/utils/print-types'

/** The month to open there. Left out, it opens on this month's. */
const props = defineProps<{ issueId?: string }>()

const { data } = useLazyFetch<PostRoomsView>('/api/print/rooms', { server: false })
const to = computed(() => ({
  path: '/rooms/post',
  query: props.issueId && props.issueId !== data.value?.postable[0] ? { issue: props.issueId } : {},
}))
</script>

<template>
  <p v-if="(data?.rooms.length ?? 0) > 1" class="text-toned">
    <ULink :to="to" class="text-highlighted underline underline-offset-4">
      Post the gazette of every room on one page</ULink
    >: a proof for each room, then one step for all of them.
  </p>
</template>
