<script setup lang="ts">
// Writing it instead of saying it: one large box. What is typed is kept as it is.
import { STORY_TYPED_MAX } from '../../../shared/utils/story-types'
import { today } from '../../utils/story-time'

const props = defineProps<{
  base: string
  extra?: Record<string, string>
  question: { id: string; text: string } | null
  family: string
}>()
const emit = defineEmits<{ given: [answer: { id: string }]; left: [] }>()
const text = ref('')
const { busy, failure, run } = useInlineAction()
const mayLeave = useUnsaved(() => !!text.value.trim())
const leave = () => {
  if (mayLeave()) emit('left')
}

async function give() {
  if (!text.value.trim()) {
    failure.value = 'There is nothing written yet.'
    return
  }
  await run(async () => {
    const answer = await $fetch<{ id: string }>(`${props.base}/typed`, {
      method: 'POST',
      body: {
        ...props.extra,
        questionId: props.question?.id ?? null,
        toldOn: today(),
        text: text.value,
      },
    })
    text.value = ''
    emit('given', answer)
  }, 'It has not gone yet, and it is still here. Is this connected to the internet? Try again.')
}
</script>

<template>
  <div class="ph-no-capture flex flex-col gap-8">
    <StoryScreen :title="question?.text ?? 'Tell us anything you like'">
      <p>
        We keep it exactly as you write it. Everyone in {{ family }} will be able to read it. It is
        not encrypted, so we could read it too.
      </p>
    </StoryScreen>
    <UFormField label="Your answer" :ui="{ label: 'text-2xl' }">
      <UTextarea
        v-model="text"
        :rows="8"
        autoresize
        :maxlength="STORY_TYPED_MAX"
        class="w-full"
        :ui="{ base: 'p-4 font-serif text-2xl' }"
      />
    </UFormField>
    <p v-if="failure" role="alert" class="text-2xl text-toned">{{ failure }}</p>
    <StoryBigButton icon="i-lucide-check" :loading="busy" @press="give">
      Give it to the family
    </StoryBigButton>
    <StoryBigButton plain @press="leave">Go back</StoryBigButton>
  </div>
</template>
