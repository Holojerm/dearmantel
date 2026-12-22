<script setup lang="ts">
// Reading the note exactly as it will be printed, and then saying when it is
// wanted. Three states, and one button each: no pages yet, pages nobody has
// opened, pages that have been read.
import { addDays, type LocalDate } from '#layers/post/shared/utils/calendar'

import type { GiftNoteView, GiftView } from '../../../../shared/utils/gift-types'
import { planLetter } from '../../../../shared/utils/letter-days'
import { giftChance, giftDay, giftWindow } from '../../../utils/gift-words'

const props = defineProps<{
  name: string
  note: GiftNoteView
  days: GiftView['days']
  /** Where the pages are. */
  src: string
  /** The gazette is paid for already, so saying yes is the last step. */
  paid: boolean
  busy: 'make' | 'approve' | null
}>()
const emit = defineEmits<{ make: []; opened: []; approve: [arriveBy: LocalDate | null] }>()

/** Nothing is delivered on the Sunday itself. */
const mothersDayPost = addDays(props.days.mothersDay, -1)
const mothersDayNear =
  props.days.mothersDay <= props.days.last && mothersDayPost >= props.days.first
const { arriveBy } = props.note
const when = ref<'soon' | 'mothers' | 'day'>(
  !arriveBy ? 'soon' : mothersDayNear && arriveBy === mothersDayPost ? 'mothers' : 'day',
)
const day = ref<LocalDate>(when.value === 'day' && arriveBy ? arriveBy : '')
const choices = [
  { value: 'soon', label: 'As soon as it can' },
  ...(mothersDayNear
    ? [{ value: 'mothers', label: `For Mother's Day, ${giftDay(props.days.mothersDay)}` }]
    : []),
  { value: 'day', label: 'By a day I choose' },
]
const wanted = computed<LocalDate | null>(() =>
  when.value === 'soon' ? null : when.value === 'mothers' ? mothersDayPost : day.value || null,
)
const inRange = computed(
  () => when.value !== 'day' || (day.value >= props.days.first && day.value <= props.days.last),
)
const plan = computed(() => (inRange.value ? planLetter(wanted.value, new Date()) : null))
</script>

<template>
  <div class="flex flex-col gap-5">
    <template v-if="!note.made">
      <p class="text-toned">
        Your words are saved. The pages are made next, exactly as they would be printed. Nothing is
        sent to the printer.
      </p>
      <UButton class="self-start" :loading="busy === 'make'" @click="emit('make')">
        Make the pages
      </UButton>
    </template>
    <template v-else>
      <p class="text-toned">
        One sheet, printed on both sides: your words on the front, what the gazette is on the back.
        <template v-if="!note.read">Open it and read both sides before it can go.</template>
      </p>
      <!-- A plain link: the pages are a PDF, which a phone opens and a printer prints. -->
      <UButton
        :to="src"
        external
        target="_blank"
        class="self-start"
        :color="note.read ? 'neutral' : 'primary'"
        :variant="note.read ? 'outline' : 'solid'"
        @click="emit('opened')"
      >
        {{ note.read ? 'Read the pages again' : 'Read the pages' }}
      </UButton>
      <form v-if="note.read" class="flex flex-col gap-4" @submit.prevent="emit('approve', wanted)">
        <URadioGroup v-model="when" :items="choices" legend="When should it arrive?" />
        <UFormField
          v-if="when === 'day'"
          label="The day you need it by"
          name="arrive-by"
          :help="`Up to ${giftDay(days.last)}.`"
        >
          <UInput v-model="day" type="date" :min="days.first" :max="days.last" size="lg" />
        </UFormField>
        <div v-if="plan && (when !== 'day' || day)" class="text-default" aria-live="polite">
          <p>
            It goes to the printer on {{ giftDay(plan.handOff) }}.
            <template v-if="wanted">{{ giftChance(plan) }}</template>
            <template v-else>It should arrive {{ giftWindow(plan) }}.</template>
          </p>
          <p v-if="when === 'mothers' && !paid && plan.chance === 'safe'" class="text-toned">
            There is no post on the Sunday. Pay by {{ giftDay(days.mothersDaySafe) }}, and even a
            slow post makes it.
          </p>
        </div>
        <p class="text-sm text-muted">
          These are the printer's and the post office's own times, not a promise.
          {{ paid ? '' : 'It goes only once the gazette is paid for.' }} We are not told when it
          arrives, and neither are you.
        </p>
        <UButton
          type="submit"
          class="self-start"
          :loading="busy === 'approve'"
          :disabled="!plan || (when === 'day' && !day)"
        >
          {{ paid ? 'The pages are right. Post them' : 'The pages are right' }}
        </UButton>
      </form>
    </template>
  </div>
</template>
