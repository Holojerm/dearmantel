<script setup lang="ts">
// Starting to keep somebody's stories. The first thing is that they were asked:
// a present nobody wanted is a chore every month.
import { CAREFUL, type StoryCare } from '../../../../../shared/utils/questions'
import { STORY_NAME_MAX, type StoriesView } from '../../../../../shared/utils/story-types'

definePageMeta({ middleware: 'auth' })
const familyId = String(useRoute().params.family)
const { data: page, error } = await useFetch<StoriesView>(`/api/room/${familyId}/stories`)
const people = computed(
  () =>
    page.value?.people.map((one) => ({
      value: one.id,
      label: one.me ? `${one.name} (you)` : one.name,
      description: one.postOnly ? 'Gets post only' : undefined,
    })) ?? [],
)
const teller = ref<string | undefined>(
  people.value.length === 1 ? people.value[0]?.value : undefined,
)
const person = computed(() => page.value?.people.find((one) => one.id === teller.value))
const name = ref('')
watch(person, (now) => (name.value = now?.name.split(' ')[0] ?? ''), { immediate: true })
const called = computed(() => name.value.trim() || 'They')
const agreed = ref(false)
const care = ref<StoryCare>({ ...CAREFUL })
const { busy, failure, run } = useInlineAction()

async function start() {
  if (!teller.value) return void (failure.value = 'Choose who it is for.')
  if (!name.value.trim()) return void (failure.value = 'Say what the family calls them.')
  if (!agreed.value) return void (failure.value = `Ask ${called.value} first. It has to be a yes.`)
  await run(async () => {
    const { id } = await $fetch<{ id: string }>(`/api/room/${familyId}/stories`, {
      method: 'POST',
      body: { teller: teller.value, name: name.value, agreed: true, care: care.value },
    })
    await navigateTo(`/room/${familyId}/stories/${id}/questions`)
  })
}
useSeo({
  title: 'Ask for their stories',
  description: 'Whose, and what not to ask.',
  noindex: true,
})
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-6 py-8 sm:py-12">
    <FailureAlert v-if="error || !page" message="You are not in that family." />
    <template v-else>
      <header>
        <p class="text-sm text-muted">The room of {{ page.family.name }}</p>
        <h1 class="text-3xl text-highlighted">Whose stories?</h1>
      </header>
      <p v-if="!people.length" class="text-muted">
        Everyone in this family has been asked already.
      </p>
      <form v-else class="flex flex-col gap-8" @submit.prevent="start">
        <URadioGroup v-model="teller" :items="people" legend="Who has plenty to tell?" />
        <template v-if="teller">
          <UFormField
            label="What does the family call them?"
            name="called"
            help="Printed above every question: “A question for Rose”."
          >
            <UInput
              v-model="name"
              :maxlength="STORY_NAME_MAX"
              size="lg"
              class="w-full"
              autocomplete="off"
            />
          </UFormField>
          <UCheckbox
            v-model="agreed"
            :label="
              person?.me
                ? 'I would like to be asked one question a month'
                : `I have asked ${called}, and it was a yes`
            "
            :description="
              person?.me
                ? undefined
                : 'Tell them that the whole family will hear the answers, and that they can leave out any question, or stop.'
            "
          />
          <StoryCare v-model="care" :name="called" />
          <p class="text-sm text-muted">
            Only you see what you choose here, though the others might guess from which questions
            they can pick. {{ called }} can read it in the copy of their own data, if they have an
            account.
          </p>
          <FailureAlert :message="failure" />
          <UButton type="submit" size="lg" class="self-start" :loading="busy">
            Choose the first questions
          </UButton>
        </template>
      </form>
    </template>
  </div>
</template>
