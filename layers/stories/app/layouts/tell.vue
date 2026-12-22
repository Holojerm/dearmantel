<script setup lang="ts">
// For someone telling something: one thing on the screen, and nothing to press
// by mistake. No menu, no places, no footer. DESIGN.md › The house says why
// this is the one page without them.
</script>

<template>
  <div class="min-h-dvh overflow-x-clip bg-default">
    <main id="main" class="mx-auto flex max-w-2xl flex-col gap-8 px-6 py-8 sm:py-16">
      <slot />
    </main>
  </div>
</template>
