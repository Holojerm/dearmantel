<script setup lang="ts">
// Where and when mail arrives, after sign-up. Mail days and the hour change
// from tomorrow; a new city changes the time zone at once.
import {
  DELIVERY_HOURS,
  MAIL_WEEKDAYS,
  mailDaysFromWeekdays,
  weekdaysFromMailDays,
} from '../../../shared/utils/mail-days'
import type { CityOption, PostalProfile } from '../../composables/usePostalProfile'

definePageMeta({ middleware: 'auth' })

const postal = usePostalProfile()
const profile = computed(() => postal.profile.value ?? null)

const days = ref<string[]>([])
const hour = ref(10)
const { query, options, clear } = useCitySearch()
const pending = ref<'mail' | 'city' | null>(null)
const failure = ref<string | null>(null)
const saved = ref<string | null>(null)

function show(next: PostalProfile) {
  days.value = weekdaysFromMailDays(next.pendingMailDays ?? next.mailDays).map(String)
  hour.value = next.pendingDeliveryHour ?? next.deliveryHour
}

onMounted(async () => {
  const loaded = await postal.load()
  if (!loaded) return await navigateTo('/welcome', { replace: true })
  show(loaded)
})

const startsOn = computed(() =>
  profile.value?.pendingFrom ? longDay(profile.value.pendingFrom) : null,
)

async function put(kind: 'mail' | 'city', body: Record<string, unknown>, done: string) {
  pending.value = kind
  failure.value = null
  saved.value = null
  try {
    const result = await $fetch<{ profile: PostalProfile }>(`/api/post/profile/${kind}`, {
      method: 'PUT',
      body,
    })
    postal.set(result.profile)
    show(result.profile)
    saved.value = done
  } catch {
    failure.value = 'Could not save that. Try again.'
  } finally {
    pending.value = null
  }
}

const saveMail = () =>
  put(
    'mail',
    {
      mailDays: mailDaysFromWeekdays(days.value.map(Number)),
      deliveryHour: hour.value,
    },
    'Saved. Changes to your days and hour start tomorrow.',
  )

async function move(option: CityOption) {
  await put('city', { cityId: option.id }, `Moved to ${option.name}.`)
  clear()
}

useSeo({
  title: 'Your post',
  description: 'Your city, your mail days and your delivery hour.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-md flex-col gap-6 py-8 sm:py-12">
    <div>
      <h1 class="text-3xl text-highlighted">Your post</h1>
      <p class="mt-2 font-serif text-lg text-toned">
        Where your letters arrive, on which days, and at what hour. Letters already on their way
        keep the arrival day they were given.
      </p>
    </div>

    <FailureAlert :message="failure" />
    <UAlert
      v-if="saved"
      color="success"
      variant="subtle"
      icon="i-lucide-check"
      :description="saved"
    />

    <UCard v-if="profile">
      <form class="flex flex-col gap-6" @submit.prevent="saveMail">
        <UFormField
          label="Mail days"
          name="days"
          help="The days post arrives on your mantel. There is no post on Sunday."
        >
          <UCheckboxGroup
            v-model="days"
            :items="MAIL_WEEKDAYS"
            :ui="{ item: 'items-center', label: 'pointer-coarse:py-3' }"
          />
        </UFormField>
        <UFormField label="Delivery hour" name="hour" help="Your local time.">
          <USelect v-model="hour" :items="DELIVERY_HOURS" size="lg" class="w-full" />
        </UFormField>
        <p v-if="startsOn" class="text-sm text-muted">
          A change is waiting. It starts on {{ startsOn }}.
        </p>
        <UButton
          type="submit"
          class="self-start"
          :loading="pending === 'mail'"
          :disabled="days.length === 0"
        >
          Save days and hour
        </UButton>
      </form>
    </UCard>

    <UCard v-if="profile">
      <div class="flex flex-col gap-4">
        <p>
          <span class="text-muted">Your city is </span>
          <span class="text-highlighted">{{ profile.cityName }}, {{ profile.country }}</span>.
        </p>
        <UFormField
          label="Move to another city"
          name="city"
          help="Start typing and pick it from the list. Your time zone changes straight away."
        >
          <CityPicker
            v-model="query"
            :options="options"
            :loading="pending === 'city'"
            @pick="move"
          />
        </UFormField>
      </div>
    </UCard>

    <!-- Being told when post arrives, on this device. Renders nothing where a
         browser can neither install the app nor show a notification. -->
    <PwaDeviceSettings />
  </div>
</template>
