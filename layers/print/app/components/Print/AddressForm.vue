<script setup lang="ts">
// One postal address in the United States. The page decides what it is for
// and sends it; the server checks it with the printer before it is kept.
import { US_STATES } from '#layers/room/shared/utils/us-states'

import {
  postalAddressSchema,
  PRINT_NAME_MAX,
  PRINT_STREET_MAX,
  type PostalAddress,
} from '../../../shared/utils/print-types'

const props = defineProps<{
  nameLabel: string
  submitLabel: string
  /** Set apart from another form on the page, for field ids and autofill. */
  section: string
  /** What the form starts with, to correct it. Blank without one. */
  address?: PostalAddress | null
  busy?: boolean
}>()
const emit = defineEmits<{ submit: [address: PostalAddress] }>()

const start = props.address
const state = reactive({
  name: start?.name ?? '',
  line1: start?.line1 ?? '',
  line2: start?.line2 ?? '',
  city: start?.city ?? '',
  // The schema that saved it takes only these codes.
  state: start?.state as (typeof US_STATES)[number][0] | undefined,
  zip: start?.zip ?? '',
})
const states = US_STATES.map(([value, label]) => ({ value, label }))
const fill = (field: string) => `section-${props.section} ${field}`
</script>

<template>
  <UForm
    :schema="postalAddressSchema"
    :state="state"
    class="flex flex-col gap-4"
    @submit="emit('submit', $event.data)"
  >
    <UFormField :label="nameLabel" name="name">
      <UInput
        v-model="state.name"
        :maxlength="PRINT_NAME_MAX"
        :autocomplete="fill('name')"
        size="lg"
        class="w-full"
      />
    </UFormField>
    <UFormField label="Street address" name="line1">
      <UInput
        v-model="state.line1"
        :maxlength="PRINT_STREET_MAX"
        :autocomplete="fill('address-line1')"
        size="lg"
        class="w-full"
      />
    </UFormField>
    <UFormField label="Flat, unit or suite" name="line2" hint="If there is one">
      <UInput
        v-model="state.line2"
        :maxlength="PRINT_STREET_MAX"
        :autocomplete="fill('address-line2')"
        size="lg"
        class="w-full"
      />
    </UFormField>
    <div class="grid gap-4 sm:grid-cols-3">
      <UFormField label="City" name="city">
        <UInput
          v-model="state.city"
          :autocomplete="fill('address-level2')"
          size="lg"
          class="w-full"
        />
      </UFormField>
      <UFormField label="State" name="state">
        <USelect
          v-model="state.state"
          :items="states"
          placeholder="Choose"
          :ui="{ placeholder: 'text-muted' }"
          :autocomplete="fill('address-level1')"
          size="lg"
          class="w-full"
        />
      </UFormField>
      <UFormField label="ZIP code" name="zip">
        <UInput
          v-model="state.zip"
          inputmode="numeric"
          :autocomplete="fill('postal-code')"
          size="lg"
          class="w-full"
        />
      </UFormField>
    </div>
    <UButton type="submit" :loading="busy" class="self-start">{{ submitLabel }}</UButton>
  </UForm>
</template>
