<script setup lang="ts">
// The way out of the pages where somebody tells something. It loads the next
// page afresh, so that the microphone these pages may use stays behind.
defineProps<{ to: string }>()
</script>

<template>
  <UButton
    :to="to"
    external
    block
    color="neutral"
    variant="outline"
    class="min-h-24 text-center text-2xl"
  >
    <slot />
  </UButton>
</template>
