<script setup lang="ts">
// The way to your own stories, for somebody who has told any. Nothing otherwise.
import type { ToldByMe } from '../../../shared/utils/story-types'

const { data } = await useFetch<ToldByMe[]>('/api/told', { default: () => [] })
</script>

<template>
  <ULink v-if="data?.length" to="/told" class="self-start text-toned underline underline-offset-4">
    What you told your families
  </ULink>
</template>
