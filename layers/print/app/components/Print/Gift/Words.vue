<script setup lang="ts">
// The giver's own words, set as the page they will be printed on. What fits
// here fits on paper: both sides count lines the same way (gift-layout.ts).
import { giftFits, GIFT_GREETING_MAX, GIFT_SIGNED_MAX } from '../../../../shared/utils/gift-layout'
import { giftWordsSchema, type GiftWords } from '../../../../shared/utils/gift-types'

const props = defineProps<{
  familyId: string
  /** What the family calls the person it is to. */
  to: string
  /** The giver's name, to sign it with until they change it. */
  from: string
  words: GiftWords | null
  busy: boolean
}>()
const emit = defineEmits<{ save: [words: GiftWords] }>()

const state = reactive<GiftWords>({
  greeting: props.words?.greeting || `Dear ${props.to},`,
  words: props.words?.words ?? '',
  signed: props.words?.signed || props.from,
  photoId: props.words?.photoId ?? null,
})
const tooLong = computed(() => !giftFits(state.words))
</script>

<template>
  <UForm
    :schema="giftWordsSchema"
    :state="state"
    class="flex flex-col gap-6"
    @submit="emit('save', $event.data)"
  >
    <div class="flex flex-col gap-5 rounded-sm border border-default bg-elevated px-5 py-6 sm:px-8">
      <UFormField label="How it starts" name="greeting">
        <UInput
          v-model="state.greeting"
          :maxlength="GIFT_GREETING_MAX"
          size="xl"
          class="w-full"
          :ui="{ base: 'font-serif' }"
          autocomplete="off"
        />
      </UFormField>
      <UFormField
        label="What you want to say"
        name="words"
        help="It comes before the first gazette does. A few lines are plenty."
        :error="tooLong ? 'That is more than fits on the page. Take out a line or two.' : undefined"
      >
        <UTextarea
          v-model="state.words"
          :rows="9"
          autoresize
          size="xl"
          class="w-full"
          :ui="{ base: 'font-serif' }"
        />
      </UFormField>
      <UFormField label="How you sign it" name="signed">
        <UInput
          v-model="state.signed"
          :maxlength="GIFT_SIGNED_MAX"
          size="xl"
          class="w-full"
          :ui="{ base: 'font-serif italic' }"
          autocomplete="off"
        />
      </UFormField>
    </div>
    <PrintGiftPhoto v-model="state.photoId" :family-id="familyId" />
    <p class="text-sm text-muted">
      On the back we say what the gazette is, that you have paid for it, and that nobody will ask
      them for money.
    </p>
    <UButton type="submit" class="self-start" :loading="busy">
      {{ busy ? 'Making the pages' : 'Save it and make the pages' }}
    </UButton>
  </UForm>
</template>
