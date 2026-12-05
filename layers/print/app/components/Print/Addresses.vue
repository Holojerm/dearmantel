<script setup lang="ts">
// Where the gazette goes and where it says it came from. Both are the
// person's own to add and remove, and nobody else in the family sees them.
import type { SavedAddress } from '../../../shared/utils/print-types'

defineProps<{
  familyId: string
  households: SavedAddress[]
  returnAddress: SavedAddress | null
}>()
const emit = defineEmits<{ changed: [] }>()
const householdId = defineModel<string | null>('householdId', { required: true })
</script>

<template>
  <div class="flex flex-col gap-8">
    <PrintHouseholds
      v-model:household-id="householdId"
      :family-id="familyId"
      :households="households"
      @changed="emit('changed')"
    />
    <PrintReturnAddress
      :family-id="familyId"
      :return-address="returnAddress"
      @changed="emit('changed')"
    />
  </div>
</template>
