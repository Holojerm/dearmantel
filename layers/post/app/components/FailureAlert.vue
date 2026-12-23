<script setup lang="ts">
// A failure said where it happened, the same way on every page, and read out
// by a screen reader when it appears. Renders nothing while there is no message.
defineProps<{ message?: string | null }>()
</script>

<template>
  <UAlert
    v-if="message"
    role="alert"
    color="error"
    variant="subtle"
    icon="i-lucide-circle-alert"
    :description="message"
  />
</template>
