<script setup lang="ts">
// The last step of sign-up: where mail arrives. Mail days and the hour start
// as every weekday at ten and stay folded away, because a new person has no
// reason yet to prefer anything else and can change both in settings. Other
// layers add what they need asked here too (./../../utils/welcome-fields.ts).
import {
  DELIVERY_HOURS,
  MAIL_WEEKDAYS,
  mailDaysFromWeekdays,
  mailRhythm,
} from '../../../shared/utils/mail-days'
import type { CityOption } from '../../composables/usePostalProfile'
import type { WelcomeFieldHandle } from '../../utils/welcome-fields'

definePageMeta({ middleware: 'auth' })

const postal = usePostalProfile()

const city = ref<CityOption | null>(null)
const { query, options } = useCitySearch(city)
const days = ref(MAIL_WEEKDAYS.map((day) => day.value))
const hour = ref(10)
const pending = ref(false)
const failure = ref<string | null>(null)
const choosingDays = ref(false)
const extraFields = welcomeFields()
const extras = useTemplateRef<WelcomeFieldHandle[]>('extras')

function choose(option: CityOption) {
  city.value = option
  query.value = cityPlace(option)
  options.value = []
}

const mailDays = computed(() => mailDaysFromWeekdays(days.value.map(Number)))
const ready = computed(
  () =>
    Boolean(city.value) &&
    days.value.length > 0 &&
    // A field still loading has not been answered.
    (extras.value ?? []).length === extraFields.length &&
    (extras.value ?? []).every((extra) => extra.ready),
)
const rhythm = computed(() => mailRhythm(days.value.map(Number), hour.value))

async function submit() {
  if (!city.value) return
  pending.value = true
  failure.value = null
  try {
    for (const extra of extras.value ?? []) {
      if (!(await extra.save())) return
    }
    await postal.create({
      cityId: city.value.id,
      mailDays: mailDays.value,
      deliveryHour: hour.value,
    })
    // Nobody to write to yet: the people page is where a new account starts.
    await navigateTo('/people')
  } catch {
    failure.value = 'Could not save that. Try again.'
  } finally {
    pending.value = false
  }
}

onMounted(async () => {
  if (await postal.load()) await navigateTo('/people', { replace: true })
})

useSeo({
  title: 'Where your mail arrives',
  description: 'Choose your city. Your mail days and delivery hour can be changed too.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-md flex-col gap-6 py-8 sm:py-12">
    <div>
      <h1 class="text-3xl text-highlighted">Where your mail arrives</h1>
      <p class="mt-2 font-serif text-lg text-toned">
        Letters take longer the farther they travel, and arrive in the morning where you are. We
        keep the city, never your location.
      </p>
    </div>

    <UCard>
      <form class="flex flex-col gap-6" @submit.prevent="submit">
        <component
          :is="field.component"
          v-for="field in extraFields"
          :key="field.id"
          ref="extras"
        />

        <UFormField label="Your city" name="city" help="Start typing and pick it from the list.">
          <CityPicker v-model="query" :options="options" placeholder="Chicago" @pick="choose" />
        </UFormField>

        <template v-if="choosingDays">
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
        </template>
        <p v-else class="text-sm text-muted">
          Post will come {{ rhythm }}, your time.
          <UButton variant="link" class="p-0" @click="choosingDays = true">Change</UButton>
        </p>

        <FailureAlert :message="failure" />
        <UButton type="submit" size="lg" block :loading="pending" :disabled="!ready">
          Continue
        </UButton>
      </form>
    </UCard>
  </div>
</template>
