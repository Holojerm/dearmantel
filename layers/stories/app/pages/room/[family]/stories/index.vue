<script setup lang="ts">
// Whose stories this family keeps: one person, or a short list of them.
import type { StoriesView } from '../../../../../shared/utils/story-types'

definePageMeta({ middleware: 'auth' })
const familyId = String(useRoute().params.family)
const { data: page, error } = await useFetch<StoriesView>(`/api/room/${familyId}/stories`)
useSeo({ title: 'Stories', description: 'What someone in the family told you.', noindex: true })
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-6 py-8 sm:py-12">
    <FailureAlert v-if="error || !page" message="You are not in that family." />
    <template v-else>
      <header>
        <p class="text-sm text-muted">The room of {{ page.family.name }}</p>
        <h1 class="text-3xl text-highlighted">Stories</h1>
      </header>
      <RoomTabs :family-id="familyId" />
      <RoomNotice />

      <p class="font-serif text-lg text-toned">
        One question a month for someone who has plenty to tell. They answer out loud or on paper,
        you keep what they said, and after a while it is a book.
      </p>

      <ul v-if="page.books.length" class="flex flex-col divide-y divide-default">
        <li v-for="book in page.books" :key="book.id" class="py-4">
          <ULink
            :to="`/room/${familyId}/stories/${book.id}`"
            class="font-display text-2xl text-highlighted underline-offset-4 hover:underline"
          >
            {{ book.mine ? 'What you told them' : `What ${book.name} told you` }}
          </ULink>
          <p class="text-sm text-muted">
            {{
              book.lookedAfterBy
                ? `${book.lookAfter ? 'You look' : `${book.lookedAfterBy} looks`} after the questions.`
                : 'Nobody looks after the questions now.'
            }}
            <template v-if="!book.asking">No more are asked.</template>
            <template v-if="book.memberName && !book.mine">
              {{ book.name }} is {{ book.memberName }} in this family.
            </template>
          </p>
        </li>
      </ul>

      <UButton
        v-if="!page.family.closed && page.people.length"
        :to="`/room/${familyId}/stories/start`"
        size="lg"
        class="self-start"
        :color="page.books.length ? 'neutral' : 'primary'"
        :variant="page.books.length ? 'outline' : 'solid'"
      >
        {{ page.books.length ? 'Ask someone else too' : 'Ask someone for their stories' }}
      </UButton>
    </template>
  </div>
</template>
