<script setup lang="ts">
// The way from a gazette on screen to posting it on paper, shown only to
// someone who may post one. It asks after the page has loaded, so reading a
// gazette never waits on it.
const props = defineProps<{ familyId: string; issueId: string }>()

const { data } = useLazyFetch<{ allowed: boolean }>(`/api/print/${props.familyId}/may-post`, {
  server: false,
})
</script>

<template>
  <ULink
    v-if="data?.allowed"
    :to="`/room/${familyId}/post/${issueId}`"
    class="self-start underline underline-offset-4"
  >
    Post this gazette on paper
  </ULink>
</template>
