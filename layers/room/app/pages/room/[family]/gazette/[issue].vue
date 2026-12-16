<script setup lang="ts">
// One gazette or almanac, laid out like a small paper: a masthead, the photos
// of the period with what was written under them, and where people said they
// were. Built from the room as it stands, so a deleted photo is not in it.
import {
  roomIssueLabel,
  roomPhotoDay,
  type RoomIssue,
} from '../../../../../shared/utils/room-issue'
import type { RoomPhoto } from '../../../../../shared/utils/room-types'

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const familyId = String(route.params.family)
const issueId = String(route.params.issue)

const { data: issue, error } = await useFetch<RoomIssue>(`/api/room/${familyId}/issues/${issueId}`)

const almanac = computed(() => issue.value?.kind === 'almanac')
const name = computed(() => (almanac.value ? 'Almanac' : 'Gazette'))
const total = computed(() => (issue.value?.months ?? []).reduce((sum, m) => sum + m.total, 0))

const day = (at: string) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })
// The day it was taken where the camera recorded one and the roomPhotoDates
// flag is on, else the day it was added.
const dated = useRuntimeConfig().public.roomPhotoDates === true
const byline = (photo: RoomPhoto) =>
  `${photo.uploaderName ? `${photo.uploaderName}, ` : ''}${roomPhotoDay(photo, dated ? photo.takenOn : null)}`

useSeo({
  title: () => `${name.value}, ${roomIssueLabel(issueId)}`,
  description: 'A family room, laid out to read.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-3xl flex-col gap-6 py-8 sm:py-12">
    <template v-if="error || !issue">
      <UAlert
        color="neutral"
        variant="subtle"
        icon="i-lucide-newspaper"
        description="There is no issue for that time. One comes out when its month or year is over and something was added in it."
      />
      <ULink :to="`/room/${familyId}/gazette`" class="self-start underline underline-offset-4">
        Every issue
      </ULink>
    </template>

    <template v-else>
      <RoomTabs :family-id="familyId" />

      <header class="border-y-2 border-default py-6 text-center">
        <p class="font-mono text-xs tracking-wide text-muted uppercase">{{ issue.family.name }}</p>
        <h1 class="mt-1 text-5xl text-highlighted">{{ name }}</h1>
        <p class="mt-2 font-serif text-lg text-toned">
          {{ almanac ? `The year ${roomIssueLabel(issue.id)}` : roomIssueLabel(issue.id) }}
          <template v-if="total"> · {{ total }} {{ total === 1 ? 'photo' : 'photos' }}</template>
        </p>
      </header>

      <section
        v-for="month in issue.months"
        :key="month.id"
        :aria-labelledby="`month-${month.id}`"
        class="flex flex-col gap-4"
      >
        <h2 :id="`month-${month.id}`" class="text-2xl text-highlighted">
          {{ almanac ? roomIssueLabel(month.id) : 'Photos' }}
        </h2>
        <!-- Laid out like a paper at every width: the month's first photo
             across the page, the rest in two columns read top to bottom, so a
             phone shows a month in a few screens rather than one photo each. -->
        <ul class="columns-2 gap-4 sm:gap-6">
          <li
            v-for="(photo, index) in month.photos"
            :key="photo.id"
            class="mb-6 break-inside-avoid"
            :class="{ 'mb-8 [column-span:all]': index === 0 }"
          >
            <RoomIssuePhoto
              :family-id="familyId"
              :photo="photo"
              :byline="byline(photo)"
              :lead="index === 0"
            />
          </li>
        </ul>
        <p v-if="month.total > month.photos.length" class="text-sm text-muted">
          And {{ month.total - month.photos.length }} more in
          <ULink :to="`/room/${familyId}`" class="underline underline-offset-4">the album</ULink>.
        </p>
      </section>

      <section v-if="issue.places.length" aria-labelledby="places-heading">
        <h2 id="places-heading" class="text-2xl text-highlighted">Where people said they were</h2>
        <ul class="mt-2 flex flex-col divide-y divide-default">
          <li v-for="person in issue.places" :key="person.userId" class="py-3">
            <p class="text-highlighted">{{ person.name }}</p>
            <p class="text-sm text-muted">
              <template v-for="(stop, index) in person.stops" :key="stop.at">
                <template v-if="index">, then </template>
                <span class="text-default">{{ stop.city }}, {{ stop.country }}</span>
                from {{ day(stop.at) }}
              </template>
            </p>
          </li>
        </ul>
      </section>

      <RoomNotice />
      <!-- From layers/print: the room does not know how a gazette is posted. -->
      <PrintGazetteLink v-if="!almanac" :family-id="familyId" :issue-id="issue.id" />
      <ULink :to="`/room/${familyId}/gazette`" class="self-start underline underline-offset-4">
        Every issue
      </ULink>
    </template>
  </div>
</template>
