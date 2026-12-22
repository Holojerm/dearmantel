<script setup lang="ts">
// A note that is paid for and approved, up to the day it is in the post, where
// the story stops: nobody is told that it arrived.
import { localParts } from '#layers/post/shared/utils/calendar'

import type { GiftNoteView } from '../../../../shared/utils/gift-types'
import { inThePostBy, LETTER_ZONE } from '../../../../shared/utils/letter-days'
import { giftDay, giftWindow } from '../../../utils/gift-words'

const props = defineProps<{ name: string; note: GiftNoteView; busy: boolean }>()
const emit = defineEmits<{ stop: []; words: []; day: [] }>()

const waiting = computed(() => props.note.status === 'approved')
const today = localParts(new Date(), LETTER_ZONE).date
const inThePost = computed(() => today >= inThePostBy(props.note.plan.handOff))
const stoppable = computed(
  () =>
    waiting.value ||
    (props.note.status === 'printing' &&
      !!props.note.stoppableUntil &&
      new Date(props.note.stoppableUntil) > new Date()),
)
const postedOn = computed(() =>
  props.note.postedAt ? giftDay(localParts(new Date(props.note.postedAt), LETTER_ZONE).date) : null,
)
const confirming = ref(false)
</script>

<template>
  <div class="flex flex-col gap-4">
    <p v-if="waiting" class="font-serif text-lg text-default">
      The note goes to the printer on {{ giftDay(note.plan.handOff) }}. It should arrive
      {{ giftWindow(note.plan) }}.
    </p>
    <p v-else-if="note.status === 'sending'" class="font-serif text-lg text-default">
      The note is being handed to the printer today.
    </p>
    <p v-else-if="note.status === 'returned'" class="font-serif text-lg text-default">
      The post office could not deliver the note, and the paper comes back to you.
    </p>
    <p v-else class="font-serif text-lg text-default">
      <template v-if="postedOn">The note was posted on {{ postedOn }}.</template>
      <template v-else-if="inThePost">The note should be in the post by now.</template>
      <template v-else>
        The printer has had the note since {{ giftDay(note.plan.handOff) }}.
      </template>
      It should arrive {{ giftWindow(note.plan) }}. We are not told when it does.
    </p>
    <p v-if="!waiting && !note.live" class="text-toned">
      The printer is in test mode, so nothing was printed or posted.
    </p>
    <p class="text-toned">
      {{ name }} gets the first gazette when a month is over and someone in the family has posted
      it.
    </p>
    <div v-if="stoppable" class="flex flex-wrap gap-3">
      <template v-if="waiting">
        <UButton color="neutral" variant="outline" @click="emit('words')">Change the words</UButton>
        <UButton color="neutral" variant="outline" @click="emit('day')">Change the day</UButton>
      </template>
      <UButton color="neutral" variant="ghost" @click="confirming = true">Stop the note</UButton>
    </div>
    <p v-if="waiting" class="text-sm text-muted">
      If you change the words, nothing goes until you have read the pages made from them.
    </p>
    <UModal
      v-model:open="confirming"
      title="Stop the note?"
      description="It is not printed or posted. The gazette goes on: you cancel that on the gazette page."
    >
      <template #footer>
        <UButton color="neutral" variant="ghost" @click="confirming = false">Leave it</UButton>
        <UButton
          color="error"
          :loading="busy"
          @click="
            () => {
              emit('stop')
              confirming = false
            }
          "
        >
          Stop the note
        </UButton>
      </template>
    </UModal>
  </div>
</template>
