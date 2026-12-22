<script setup lang="ts">
// The words of one screen where somebody tells something. A screen takes the
// place of the one before without the page loading again, so its title takes
// the focus: a screen reader reads it, and the page is back at its top.
defineProps<{ title: string; above?: string }>()
// Focused only by the script below: a ring around the words reads as a mistake.
const unringed = 'focus:outline-none' // design-check-ignore
const heading = useTemplateRef<HTMLHeadingElement>('heading')
/** Not the first one of the page, where the browser has put them already. */
const nuxt = useNuxtApp()
onMounted(() => {
  if (nuxt.isHydrating) return
  heading.value?.focus({ preventScroll: true })
  window.scrollTo({ top: 0 })
})
</script>

<template>
  <div class="flex flex-col gap-4 text-2xl text-toned">
    <p v-if="above">{{ above }}</p>
    <h1 ref="heading" tabindex="-1" class="text-3xl text-highlighted sm:text-4xl" :class="unringed">
      {{ title }}
    </h1>
    <slot />
  </div>
</template>
