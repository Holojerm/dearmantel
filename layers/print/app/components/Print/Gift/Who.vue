<script setup lang="ts">
// Who the gazette is given to: someone in the family, or someone who is not
// and need never be, by name. Nothing else about them is asked here.
import { gazetteAddressNote } from '#layers/room/shared/utils/room-gazette-post'

import { postPersonSchema, type GiftPerson } from '../../../../shared/utils/gift-types'
import { PRINT_NAME_MAX } from '../../../../shared/utils/print-types'

const props = defineProps<{ familyId: string; people: GiftPerson[] }>()
const emit = defineEmits<{ chosen: [id: string]; changed: [] }>()

const NEW = 'new'
const choice = ref<string | undefined>(props.people.length ? undefined : NEW)
const items = computed(() => [
  ...props.people.map((person) => ({
    value: person.id,
    label: person.name,
    description:
      person.gazette === 'mine'
        ? 'You pay for their gazette'
        : gazetteAddressNote(person.addressState),
  })),
  {
    value: NEW,
    label: 'Someone who is not in the family here',
    description: 'They need no account.',
  },
])
const state = reactive({ name: '' })
const { busy, failure, run } = useInlineAction()
const removable = computed(() =>
  props.people.find(
    (person) => person.id === choice.value && person.postOnly && person.gazette === 'none',
  ),
)

const add = () =>
  run(async () => {
    const { id } = await $fetch<{ id: string }>(`/api/print/${props.familyId}/people`, {
      method: 'POST',
      body: { name: state.name },
    })
    emit('chosen', id)
  })
const remove = (id: string) =>
  run(async () => {
    await $fetch(`/api/print/${props.familyId}/people/${id}`, { method: 'DELETE' })
    choice.value = undefined
    emit('changed')
  })
</script>

<template>
  <div class="flex flex-col gap-4">
    <URadioGroup v-if="people.length" v-model="choice" :items="items" legend="The person" />
    <FailureAlert :message="failure" />
    <UForm
      v-if="choice === NEW"
      :schema="postPersonSchema"
      :state="state"
      class="flex flex-col gap-4"
      @submit="add"
    >
      <UFormField
        label="What the family calls them"
        name="name"
        help="Like Mom, or Aunt Rose. Their full name goes with the address, on the next step."
      >
        <UInput
          v-model="state.name"
          :maxlength="PRINT_NAME_MAX"
          size="lg"
          class="w-full"
          autocomplete="off"
        />
      </UFormField>
      <p class="text-sm text-muted">
        We keep the name for a week if you do not go on, and then delete it.
      </p>
      <UButton type="submit" class="self-start" :loading="busy">Go on to the address</UButton>
    </UForm>
    <div v-else-if="choice" class="flex flex-wrap items-center gap-x-6 gap-y-2">
      <UButton :disabled="busy" @click="emit('chosen', choice)">Give it to them</UButton>
      <UButton
        v-if="removable"
        variant="link"
        color="neutral"
        class="p-0"
        :loading="busy"
        @click="remove(removable.id)"
      >
        Take {{ removable.name }} off this list
      </UButton>
    </div>
  </div>
</template>
