<script setup lang="ts">
// The box and list of `useCitySearch`, for inside a `UFormField`: type, then
// press a city. What a press does is the page's.
import type { CityOption } from '../composables/usePostalProfile'

defineProps<{ options: CityOption[]; loading?: boolean; placeholder?: string }>()
const emit = defineEmits<{ pick: [city: CityOption] }>()
const query = defineModel<string>({ required: true })
</script>

<template>
  <UInput v-model="query" autocomplete="off" size="lg" class="w-full" :placeholder="placeholder" />
  <ul v-if="options.length" class="mt-2 flex flex-col divide-y divide-default">
    <li v-for="city in options" :key="city.id">
      <UButton
        color="neutral"
        variant="ghost"
        block
        class="justify-start"
        :loading="loading"
        @click="emit('pick', city)"
      >
        {{ cityPlace(city) }}
      </UButton>
    </li>
  </ul>
</template>
