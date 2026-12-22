<script setup lang="ts">
// A member of the family records them, on the member's own phone: which question
// it is, then a page to turn towards them. Someone with an account who was
// asked themself comes the same way, and is by themself.
import type {
  StoryBookPage,
  StoryQuestionsPage,
  ToldView,
} from '../../../../shared/utils/story-types'

definePageMeta({ layout: 'tell', middleware: 'auth' })
const route = useRoute()
const familyId = String(route.params.family)
const bookId = String(route.params.book)
const home = `/room/${familyId}/stories/${bookId}`
const { user } = useUserSession()

const { data: page, error } = await useFetch<StoryQuestionsPage>(
  `/api/room/${familyId}/stories/${bookId}/questions`,
)
const { data: whole } = await useFetch<StoryBookPage>(`/api/room/${familyId}/stories/${bookId}`)

/** Printed ones, the last first, then what comes next: she may have turned the page. */
const asked = computed(() => {
  const all = page.value?.questions.filter((one) => !one.declined) ?? []
  const printed = all.filter((one) => one.printedIn).reverse()
  return [...printed, ...all.filter((one) => !one.printedIn)].slice(0, 3)
})
const by = computed(() => (page.value?.book.mine ? undefined : (user.value?.name ?? 'Your family')))
const step = ref<'which' | 'tell' | 'write' | 'thanks'>('which')
const question = ref<{ id: string; text: string } | null>(null)
const resume = ref<ToldView | null>(null)

function choose(one: { id: string; text: string } | null) {
  question.value = one
  resume.value = null
  step.value = 'tell'
}
function goOn(one: ToldView) {
  resume.value = one
  question.value = null
  step.value = 'tell'
}
useSeo({ title: 'Record an answer', description: 'For the family’s stories.', noindex: true })
</script>

<template>
  <div :key="step" class="ph-no-capture flex flex-col gap-8">
    <template v-if="error || !page">
      <StoryScreen title="Those stories are not in this room" />
      <StoryLeave to="/rooms">Back to your rooms</StoryLeave>
    </template>

    <template v-else-if="step === 'which'">
      <StoryScreen
        :title="page.book.mine ? 'What will you tell us?' : `What is ${page.book.name} telling?`"
      >
        <p v-if="page.book.care?.gentleOnly">
          Stop if {{ page.book.name }} seems unsure or upset. There is always another day.
        </p>
      </StoryScreen>
      <StoryBigButton v-for="one in whole?.unfinished" :key="one.id" @press="goOn(one)">
        Go on with what was not finished{{ one.question ? `: ${one.question}` : '' }}
      </StoryBigButton>
      <StoryBigButton v-for="one in asked" :key="one.id" plain @press="choose(one)">
        {{ one.text }}
      </StoryBigButton>
      <StoryBigButton plain @press="choose(null)">Something else</StoryBigButton>
      <StoryLeave :to="home">Go back</StoryLeave>
    </template>

    <StoryTelling
      v-else-if="step === 'tell'"
      :base="`/api/room/${familyId}/stories/${bookId}/answers`"
      :question="question"
      :name="page.book.name"
      :family="page.family.name"
      :by="by"
      :machine="whole?.machine ?? false"
      :resume="resume"
      @given="step = 'thanks'"
      @left="step = 'which'"
      @write="step = 'write'"
    />

    <StoryWrite
      v-else-if="step === 'write'"
      :base="`/api/room/${familyId}/stories/${bookId}/answers`"
      :question="question"
      :family="page.family.name"
      @given="step = 'thanks'"
      @left="step = 'which'"
    />

    <template v-else>
      <StoryScreen :title="`Thank you, ${page.book.name}`">
        <p>The family has it now.</p>
      </StoryScreen>
      <StoryLeave :to="home">Hear it with the others</StoryLeave>
      <StoryBigButton plain @press="step = 'which'">Tell something else</StoryBigButton>
    </template>
  </div>
</template>
