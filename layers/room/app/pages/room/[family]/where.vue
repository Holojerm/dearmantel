<script setup lang="ts">
// Where everyone in the family says they are. A person picks a city from the
// list; nothing reads a device's position, and nobody is reminded or asked.
import type { RoomFamily, RoomMap, RoomWhereabouts } from '../../../../shared/utils/room-types'

definePageMeta({ middleware: 'auth' })

interface WhereView {
  family: RoomFamily
  me: string
  people: RoomWhereabouts[]
  map: RoomMap | null
}

const route = useRoute()
const familyId = String(route.params.family)
const base = `/api/room/${familyId}`

const { data, refresh, error } = await useFetch<WhereView>(`${base}/whereabouts`)
const family = computed(() => data.value?.family ?? null)
const people = computed(() => data.value?.people ?? [])
const mine = computed(() => people.value.find((person) => person.userId === data.value?.me))

const { query, options, clear } = useCitySearch()
const { busy, failure, run } = useInlineAction()

const act = (request: () => Promise<unknown>) =>
  run(async () => {
    await request()
    clear()
    await refresh()
  })
const say = (city: { id: number }) =>
  act(async () => {
    await $fetch(`${base}/checkins`, { method: 'POST', body: { cityId: city.id } })
  })

// The city their post arrives in, offered as one press: most people are at
// home, and typing the same city twice is a poor welcome. Nothing is said
// until they press it.
const postal = usePostalProfile()
const home = ref<{ id: number; name: string } | null>(null)
onMounted(async () => {
  const profile = await postal.load().catch(() => null)
  if (profile?.cityId) home.value = { id: profile.cityId, name: profile.cityName }
})
const offerHome = computed(() => home.value && mine.value?.city !== home.value.name)
const forget = () =>
  act(async () => {
    await $fetch(`${base}/checkins/forget`, { method: 'POST' })
  })

useSeo({
  title: 'Where everyone is',
  description: 'Where the people in a family say they are.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-6 py-8 sm:py-12">
    <FailureAlert v-if="error || !family" message="You are not in that family." />

    <template v-else>
      <header>
        <p class="text-sm text-muted">The room of {{ family.name }}</p>
        <h1 class="text-3xl text-highlighted">Where everyone is</h1>
      </header>
      <RoomTabs :family-id="familyId" />
      <RoomNotice />
      <FailureAlert :message="failure" />

      <RoomFamilyMap v-if="data?.map" :map="data.map" />

      <ul class="flex flex-col divide-y divide-default">
        <li
          v-for="person in people"
          :key="person.userId"
          class="flex items-center justify-between gap-4 py-3"
        >
          <p class="text-highlighted">
            {{ person.name }}{{ person.userId === data?.me ? ' (you)' : '' }}
          </p>
          <p v-if="person.city && person.at" class="text-right text-sm text-muted">
            <span class="text-default">{{ person.city }}, {{ person.country }}</span>
            <br />
            since {{ stampYearDay(person.at) }}
          </p>
          <p v-else class="text-sm text-muted">Has not said</p>
        </li>
      </ul>

      <section
        v-if="!family.closed"
        aria-labelledby="say-heading"
        class="flex flex-col gap-3 rounded-md border border-default p-4"
      >
        <h2 id="say-heading" class="text-xl text-highlighted">Say where you are</h2>
        <p class="text-sm text-muted">
          Pick a city. Only this family sees it. It shows here until you say somewhere else, and in
          the gazette for the month you said it. Nobody is ever reminded to update it, and we never
          read your device's location.
        </p>
        <UButton
          v-if="offerHome && home"
          variant="outline"
          color="neutral"
          class="self-start"
          :loading="busy"
          @click="say(home)"
        >
          I am in {{ home.name }}
        </UButton>
        <UFormField
          :label="offerHome ? 'Or another city' : 'Your city now'"
          name="where-city"
          help="Start typing and pick it."
        >
          <CityPicker v-model="query" :options="options" :loading="busy" @pick="say" />
        </UFormField>
        <UButton
          v-if="mine?.city"
          variant="ghost"
          color="neutral"
          size="sm"
          class="min-touch self-start"
          :loading="busy"
          @click="forget"
        >
          Stop showing where I am
        </UButton>
      </section>
    </template>
  </div>
</template>
