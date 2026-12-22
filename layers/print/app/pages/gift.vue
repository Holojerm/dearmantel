<script setup lang="ts">
// Where an advertisement or a link about giving the gazette lands: what they
// get, what happens when, and the way in. It is kept out of search and linked
// from nowhere until the gazette is on sale; then it gets a `publicPage` and
// loses `noindex` (README › The gift note).
import type { RoomFamily } from '#layers/room/shared/utils/room-types'

import { lastSafeDay, nextMothersDay } from '../../shared/utils/letter-days'
import { addDays } from '#layers/post/shared/utils/calendar'
import { giftDay } from '../utils/gift-words'

const { loggedIn } = useUserSession()
const { data } = await useFetch<{ rooms: RoomFamily[] }>('/api/room', {
  immediate: loggedIn.value,
  default: () => ({ rooms: [] }),
})
const rooms = computed(() => data.value.rooms.filter((room) => !room.closed))

// The day is worked out when the page is opened, so it is never last year's.
const mothersDay = nextMothersDay(new Date())
const payBy = lastSafeDay(addDays(mothersDay, -1))

const parts = [
  {
    title: 'First, a note from you',
    text: 'One sheet of paper in an envelope, with your own words on the front and a photo if you like. Your name and address are on the envelope, so it comes as post from you.',
  },
  {
    title: 'Then the gazette',
    text: 'When a month is over, the photos your family added to its room are printed in colour, with who took them and what they wrote, and posted.',
  },
  {
    title: 'Nothing for them to do',
    text: 'No account, no app, no password. If they would rather not have it, they tell you, and you stop it with one button.',
  },
]
const honest = [
  'Someone in the family chooses the photos and posts each month. A month nobody adds a photo to has little in it.',
  'It is posted in the United States only, for now.',
  'The family room and the gazette are not encrypted: everyone in the family sees them, and we and the printer could. Letters in Dear Mantel are.',
]

useSeo({
  title: 'Give the family gazette, on paper',
  description:
    'Your family photos, printed and posted each month to someone who would rather hold them, with a note from you to go first.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-2xl flex-col gap-12 py-8 sm:py-16">
    <header class="flex flex-col gap-4">
      <h1 class="text-4xl text-highlighted sm:text-5xl">
        Your family's photos, on their kitchen table
      </h1>
      <p class="font-serif text-lg text-toned">
        Give your mother the family gazette: the month's photos, printed on paper and posted to her.
        A note from you goes first, so there is something in her hands while the first month fills
        up.
      </p>
    </header>

    <ol class="flex flex-col gap-8">
      <li v-for="part in parts" :key="part.title" class="border-t border-default pt-4">
        <h2 class="text-2xl text-highlighted">{{ part.title }}</h2>
        <p class="mt-2 font-serif text-lg text-toned">{{ part.text }}</p>
      </li>
    </ol>

    <section aria-labelledby="when-heading" class="flex flex-col gap-3">
      <h2 id="when-heading" class="text-2xl text-highlighted">When the note arrives</h2>
      <p class="font-serif text-lg text-toned">
        The printer takes two working days and the post office from two to seven more. For Mother's
        Day, {{ giftDay(mothersDay) }}, pay by {{ giftDay(payBy) }}, and even a slow post makes it.
        You see the likely days before you pay, and you can always print the note at home.
      </p>
    </section>

    <section aria-labelledby="start-heading" class="flex flex-col gap-4">
      <h2 id="start-heading" class="text-2xl text-highlighted">Start with who it is for</h2>
      <template v-if="!loggedIn">
        <p class="text-toned">
          You need an account, because the photos come from your family's room. You see what it
          costs before anything is charged.
        </p>
        <UButton to="/login?redirect=/gift" class="self-start" size="lg">
          Sign in or make an account
        </UButton>
      </template>
      <template v-else-if="!rooms.length">
        <p class="text-toned">
          The gazette is made from a family room, so start your family first. It only needs a name.
        </p>
        <UButton to="/rooms" class="self-start" size="lg">Start your family</UButton>
      </template>
      <template v-else>
        <p v-if="rooms.length > 1" class="text-toned">Whose gazette is it?</p>
        <div class="flex flex-wrap gap-3">
          <UButton
            v-for="room in rooms"
            :key="room.id"
            :to="`/room/${room.id}/gift`"
            size="lg"
            :variant="rooms.length > 1 ? 'outline' : 'solid'"
            :color="rooms.length > 1 ? 'neutral' : 'primary'"
          >
            {{ rooms.length > 1 ? room.name : `Give the gazette of ${room.name}` }}
          </UButton>
        </div>
      </template>
    </section>

    <section aria-labelledby="know-heading" class="flex flex-col gap-3">
      <h2 id="know-heading" class="text-2xl text-highlighted">Worth knowing first</h2>
      <ul class="flex list-disc flex-col gap-2 pl-5 text-toned">
        <li v-for="line in honest" :key="line">{{ line }}</li>
      </ul>
    </section>
  </div>
</template>
