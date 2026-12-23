<script setup lang="ts">
// The buttons on the pages where somebody tells something: as wide as the page
// and hard to miss. A shaking hand presses twice, and the second press must not
// land on whatever took this button's place, so a button does nothing until it
// has been there for a moment. It does not pale under a pointer, as others do:
// the words on it have to stay readable to poor eyes.
defineProps<{
  /** Beside the main one: the same size, without the colour. */
  plain?: boolean
  icon?: string
  loading?: boolean
}>()
const emit = defineEmits<{ press: [] }>()

const STEADY_MS = 700
let readyAt = Infinity
onMounted(() => {
  readyAt = performance.now() + STEADY_MS
})
function press() {
  if (performance.now() >= readyAt) emit('press')
}
</script>

<template>
  <UButton
    block
    :color="plain ? 'neutral' : 'primary'"
    :variant="plain ? 'outline' : 'solid'"
    :icon="icon"
    :loading="loading"
    class="min-h-24 text-center text-2xl"
    :class="{ 'hover:bg-primary active:bg-primary': !plain }"
    :ui="{ leadingIcon: 'size-8', label: 'whitespace-normal overflow-visible' }"
    @click="press"
  >
    <slot />
  </UButton>
</template>
