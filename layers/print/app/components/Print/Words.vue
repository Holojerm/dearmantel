<script setup lang="ts">
// A few words for the household a copy goes to: a greeting at the top of the
// front page, and more on the back. Each household has its own, so the copy
// for Grandma can say something the copy for an aunt does not. Both can stay
// empty. Put together quickly, it is only the line at the top.
import {
  GAZETTE_AFTERWORD_MAX,
  GAZETTE_GREETING_MAX,
  type GazetteWords,
} from '../../../shared/utils/print-types'

const props = defineProps<{
  /** Who the copy goes to, by name. */
  recipientName: string
  /** Under a room's own heading, on the page that posts for every room. */
  sub?: boolean
  /** Put together quickly: only the line at the top. */
  quick?: boolean
}>()
const words = defineModel<GazetteWords>({ required: true })

const headingId = useId()
const set = (part: keyof GazetteWords, value: unknown) => {
  words.value = { ...words.value, [part]: String(value ?? '') }
}
const left = (text: string, max: number) => max - text.length
</script>

<template>
  <component
    :is="props.sub ? 'div' : 'section'"
    :role="props.sub ? 'group' : undefined"
    :aria-labelledby="headingId"
    class="flex flex-col gap-4"
  >
    <component
      :is="props.sub ? 'h3' : 'h2'"
      :id="headingId"
      class="text-highlighted"
      :class="props.sub ? 'text-xl' : 'text-2xl'"
    >
      A few words for {{ recipientName }}
    </component>
    <p class="text-muted">
      Only the copy for {{ recipientName }} carries {{ props.quick ? 'it' : 'these' }}. Leave
      {{ props.quick ? 'it' : 'them' }} empty and it prints without. Like the room,
      {{ props.quick ? 'it is' : 'they are' }} not encrypted, and the printer reads
      {{ props.quick ? 'it' : 'them' }}.
    </p>
    <UFormField
      label="On the front page, under the masthead"
      name="greeting"
      :help="`${left(words.greeting, GAZETTE_GREETING_MAX)} characters left.`"
    >
      <UTextarea
        :model-value="words.greeting"
        :maxlength="GAZETTE_GREETING_MAX"
        :rows="2"
        autoresize
        placeholder="Dear Mom and Dad, here is our December."
        class="w-full"
        @update:model-value="set('greeting', $event)"
      />
    </UFormField>
    <UFormField
      v-if="!props.quick"
      label="On the back page, signed with your name"
      name="afterword"
      :help="`${left(words.afterword, GAZETTE_AFTERWORD_MAX)} characters left.`"
    >
      <UTextarea
        :model-value="words.afterword"
        :maxlength="GAZETTE_AFTERWORD_MAX"
        :rows="4"
        autoresize
        class="w-full"
        @update:model-value="set('afterword', $event)"
      />
    </UFormField>
  </component>
</template>
