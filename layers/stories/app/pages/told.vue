<script setup lang="ts">
// What you told your families, in all of them, the ones you have left too.
import type { ToldByMe } from '../../shared/utils/story-types'

definePageMeta({ middleware: 'auth' })
const { data: families, error, refresh } = await useFetch<ToldByMe[]>('/api/told')
useSeo({
  title: 'What you told your families',
  description: 'Your own stories, to hear or take back.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-8 py-8 sm:py-12">
    <h1 class="text-3xl text-highlighted">What you told your families</h1>
    <FailureAlert v-if="error || !families" message="That could not be opened. Try again." />
    <template v-else>
      <WhoReads>
        The family you told can hear and read these, and we could too. They stay yours if you leave.
        Your letters stay encrypted.
      </WhoReads>
      <p v-if="!families.length" class="text-muted">You have not told any of them a story here.</p>
      <section v-for="(one, index) in families" :key="index" :aria-labelledby="`told-${index}`">
        <h2 :id="`told-${index}`" class="text-xl text-highlighted">
          <ULink v-if="one.to" :to="one.to" class="underline underline-offset-4">
            {{ one.family }}
          </ULink>
          <template v-else>A family you have left</template>
        </h2>
        <StoryTold :answers="one.answers" base="/api/told" @changed="refresh()" />
      </section>
    </template>
  </div>
</template>
