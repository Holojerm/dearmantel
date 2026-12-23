<script setup lang="ts">
// What not to ask about. Every hard subject starts out left alone, and stays so
// until somebody who knows them says it may be asked.
import {
  STORY_HAD,
  STORY_SUBJECTS,
  type StoryCare,
  type StoryHad,
  type StorySubject,
} from '../../../shared/utils/questions'
import { HAD_LABELS, SUBJECT_LABELS } from '../../utils/story-words'

defineProps<{ name: string }>()
const care = defineModel<StoryCare>({ required: true })
const set = (change: Partial<StoryCare>) => (care.value = { ...care.value, ...change })

const without = STORY_HAD.map((value) => ({ value, label: HAD_LABELS[value] }))
const subjects = STORY_SUBJECTS.map((value) => ({ value, label: SUBJECT_LABELS[value] }))
</script>

<template>
  <div class="flex flex-col gap-8">
    <UCheckboxGroup
      :model-value="care.without"
      :items="without"
      :legend="`Anyone ${name} did not have, or would not want to be asked about?`"
      :ui="{ legend: 'text-base text-highlighted' }"
      @update:model-value="set({ without: $event as StoryHad[] })"
    />
    <div class="flex flex-col gap-3">
      <UCheckboxGroup
        :model-value="care.open"
        :items="subjects"
        :legend="`We leave these alone. Which would ${name} be glad to be asked about?`"
        :ui="{ legend: 'text-base text-highlighted' }"
        @update:model-value="set({ open: $event as StorySubject[] })"
      />
      <p class="text-sm text-muted">
        A question about one you allow is offered to the family. We never put it in by ourselves.
        Only you see what is ticked here, though the others could tell from which questions they are
        offered.
      </p>
    </div>
    <UCheckbox
      :model-value="care.gentleOnly"
      :label="`${name} finds remembering hard`"
      description="Then we ask only what needs no memory: what they like, what they think, how a thing is done, what is in the room."
      @update:model-value="set({ gentleOnly: $event === true })"
    />
  </div>
</template>
