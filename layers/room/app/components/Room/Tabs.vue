<script setup lang="ts">
// The parts of one family's room.
const props = defineProps<{ familyId: string }>()
const route = useRoute()
const links = computed(() => [
  { label: 'Photos', to: `/room/${props.familyId}` },
  { label: 'Where everyone is', to: `/room/${props.familyId}/where` },
  { label: 'Gazette', to: `/room/${props.familyId}/gazette` },
  { label: 'Stories', to: `/room/${props.familyId}/stories` },
])
// A page under a tab (an issue of the gazette, one person's stories) keeps that
// tab marked. The photos are at the room itself, which every page is under.
const current = (to: string) =>
  route.path === to || (/\/(gazette|stories)$/.test(to) && route.path.startsWith(`${to}/`))
</script>

<template>
  <!-- min-touch gives each part a thumb-sized target on a phone without
       spacing the row out under a mouse. -->
  <nav aria-label="Family room" class="flex flex-wrap gap-x-6 text-sm">
    <ULink
      v-for="link in links"
      :key="link.to"
      :to="link.to"
      :aria-current="current(link.to) ? 'page' : undefined"
      class="min-touch inline-flex items-center text-muted underline-offset-4 hover:text-default aria-[current=page]:text-highlighted aria-[current=page]:underline"
    >
      {{ link.label }}
    </ULink>
  </nav>
</template>
