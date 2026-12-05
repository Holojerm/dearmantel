<script setup lang="ts">
// The way from a gazette on screen to posting it on paper, shown only to
// someone who may post one. Last month's can still go; an older one says why
// not, and still leads to what was posted of it. It asks after the page has
// loaded, so reading a gazette never waits on it.
import type { MayPostView } from '../../../shared/utils/print-types'

const props = defineProps<{ familyId: string; issueId: string }>()

const { data } = useLazyFetch<MayPostView>(`/api/print/${props.familyId}/may-post`, {
  query: { issue: props.issueId },
  server: false,
})
const page = `/room/${props.familyId}/post/${props.issueId}`
</script>

<template>
  <template v-if="data?.allowed">
    <ULink
      v-if="data.postable.includes(issueId)"
      :to="page"
      class="self-start underline underline-offset-4"
    >
      Post this gazette on paper
    </ULink>
    <p v-else class="text-muted">
      Only this month's gazette and last month's can be posted on paper.
      <ULink v-if="data.posted" :to="page" class="underline underline-offset-4">
        What you posted of this one
      </ULink>
    </p>
  </template>
</template>
