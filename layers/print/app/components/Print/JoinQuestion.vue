<script setup lang="ts">
// Someone in the family says this reader is a person the gazette is posted to.
// It is asked, never assumed: they see who says so and the state it goes to,
// and the street only once they have said yes, when it is their own address.
import { US_STATE_NAMES } from '#layers/room/shared/utils/us-states'

const props = defineProps<{ familyId: string }>()
const emit = defineEmits<{ changed: [] }>()

interface Question {
  personId: string
  name: string
  askedBy: string | null
  addressState: string | null
  also: string[]
}
const { data: questions, refresh } = await useFetch<Question[]>(
  `/api/print/${props.familyId}/people/asked`,
  { default: () => [] },
)
const { busy, failure, run } = useInlineAction()

async function answer(question: Question, yes: boolean) {
  const done = await run(async () => {
    await $fetch(`/api/print/${props.familyId}/people/${question.personId}/answer`, {
      method: 'POST',
      body: { yes },
    })
    await refresh()
  })
  if (done) emit('changed')
}
</script>

<template>
  <section
    v-for="question in questions"
    :key="question.personId"
    :aria-labelledby="`joined-${question.personId}`"
    class="flex flex-col gap-3 rounded-sm border border-default p-4"
  >
    <h2 :id="`joined-${question.personId}`" class="text-xl text-highlighted">
      Are you {{ question.name }}?
    </h2>
    <p class="text-toned">
      {{ question.askedBy ?? 'Someone in your family' }} says you are, and that the gazette by post
      <template v-if="question.addressState">
        goes to you at an address in
        {{ US_STATE_NAMES[question.addressState] ?? question.addressState }}.
      </template>
      <template v-else>is for you.</template>
      If that is you, it goes on coming, and you can see and change the address yourself.
      <template v-for="one in question.also" :key="one"> It also makes yours {{ one }}.</template>
    </p>
    <FailureAlert :message="failure" />
    <div class="flex flex-wrap gap-3">
      <UButton color="neutral" variant="outline" :loading="busy" @click="answer(question, true)">
        Yes, that is me
      </UButton>
      <UButton color="neutral" variant="ghost" :disabled="busy" @click="answer(question, false)">
        No, that is someone else
      </UButton>
    </div>
  </section>
</template>
