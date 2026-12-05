<script setup lang="ts">
// Where and when a kept mantel's post arrives, and changing it. The same
// rules as a person's own post: a new city applies at once, new days and
// hour from tomorrow, and letters already on their way keep their day.
import {
  DELIVERY_HOURS,
  MAIL_WEEKDAYS,
  mailDaysFromWeekdays,
  mailRhythm,
  weekdaysFromMailDays,
} from '#layers/post/shared/utils/mail-days'

import type { KeptPost } from '../../../shared/utils/kept'

const props = defineProps<{ mantelId: string; post: KeptPost }>()
const emit = defineEmits<{ changed: [] }>()

const open = ref(false)
const days = ref<string[]>([])
const hour = ref(10)
const { query, options, clear } = useCitySearch()
const { busy, failure, run } = useInlineAction()

watch(
  () => props.post,
  (post) => {
    days.value = weekdaysFromMailDays(post.pendingMailDays ?? post.mailDays).map(String)
    hour.value = post.pendingDeliveryHour ?? post.deliveryHour
  },
  { immediate: true },
)

const when = computed(() =>
  mailRhythm(weekdaysFromMailDays(props.post.mailDays), props.post.deliveryHour),
)

const change = (body: Record<string, number>) =>
  run(async () => {
    await $fetch('/api/letters/kept/post-change', {
      method: 'PUT',
      body: { mantelId: props.mantelId, ...body },
    })
    clear()
    emit('changed')
  }, 'Could not save that. Try again.')

const saveMail = () =>
  change({ mailDays: mailDaysFromWeekdays(days.value.map(Number)), deliveryHour: hour.value })
</script>

<template>
  <div class="flex flex-col gap-3">
    <p class="text-sm text-muted">
      Its post arrives in {{ post.city }}, {{ post.country }}, {{ when }}.
      <template v-if="post.pendingFrom">
        A change to its days and hour starts on {{ longDay(post.pendingFrom) }}.
      </template>
    </p>
    <UButton
      size="sm"
      variant="ghost"
      color="neutral"
      class="min-touch self-start"
      :aria-expanded="open"
      @click="open = !open"
    >
      {{ open ? 'Done' : 'Change its post' }}
    </UButton>

    <div v-if="open" class="flex flex-col gap-6 rounded-md border border-default p-4">
      <FailureAlert :message="failure" />
      <form class="flex flex-col gap-4" @submit.prevent="saveMail">
        <UFormField
          label="Mail days"
          name="mantel-days"
          help="The days post arrives on this mantel. There is no post on Sunday."
        >
          <UCheckboxGroup
            v-model="days"
            :items="MAIL_WEEKDAYS"
            :ui="{ item: 'items-center', label: 'pointer-coarse:py-3' }"
          />
        </UFormField>
        <UFormField label="Delivery hour" name="mantel-hour" help="The mantel's local time.">
          <USelect v-model="hour" :items="DELIVERY_HOURS" size="lg" class="w-full" />
        </UFormField>
        <UButton
          type="submit"
          variant="outline"
          color="neutral"
          class="self-start"
          :loading="busy"
          :disabled="days.length === 0"
        >
          Save days and hour
        </UButton>
        <p class="text-sm text-muted">
          They start tomorrow. Letters already on their way keep the day they were given.
        </p>
      </form>
      <UFormField
        label="Move to another city"
        name="mantel-move"
        help="Start typing and pick it. The mantel's time zone changes straight away."
      >
        <CityPicker
          v-model="query"
          :options="options"
          :loading="busy"
          @pick="(city) => change({ cityId: city.id })"
        />
      </UFormField>
    </div>
  </div>
</template>
