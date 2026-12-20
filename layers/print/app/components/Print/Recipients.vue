<script setup lang="ts">
// Who one room's gazette goes to: the members of the family it can be posted
// to, ticked. Each is a name and the state their address is in. A copy goes
// to the address on file; someone with none, or whom this issue has gone to
// already, cannot be ticked. Someone who posts without paying may add the
// address of a member who has none, here, and then tick them.
import { gazetteAddressNote } from '#layers/room/shared/utils/room-gazette-post'

import type { PostRecipient } from '../../../shared/utils/print-types'

const props = defineProps<{
  familyId: string
  recipients: PostRecipient[]
  /** The members this issue has gone to. */
  postedTo: string[]
  /** How many more households the family may post this issue to. */
  places: number
  /** Under a room's own heading, on the page that posts for every room. */
  sub?: boolean
}>()
const recipientIds = defineModel<string[]>('recipientIds', { required: true })
/** An address was added or corrected here: the page fetches who it goes to again. */
const emit = defineEmits<{ saved: [] }>()
const mayAdd = computed(() =>
  props.recipients.some((person) => person.typing && !person.addressState),
)

const headingId = useId()
const choices = computed(() =>
  props.recipients.map((person) => {
    const gone = props.postedTo.includes(person.id)
    const ticked = recipientIds.value.includes(person.id)
    const disabled =
      gone || !person.addressState || (!ticked && recipientIds.value.length >= props.places)
    return {
      value: person.id,
      label: person.name,
      description: gone ? 'this issue has gone to them' : gazetteAddressNote(person.addressState),
      disabled,
      // Faded as a whole, the reason it cannot be ticked is too faint to read:
      // only the box fades.
      ui: disabled ? { item: 'opacity-100', base: 'opacity-50', label: 'text-muted' } : undefined,
    }
  }),
)
/** More people than places: say why the rest cannot be ticked. */
const short = computed(
  () =>
    props.recipients.filter((person) => person.addressState && !props.postedTo.includes(person.id))
      .length > props.places,
)
</script>

<template>
  <!-- One landmark a page under this name: under a room it is a group. -->
  <component
    :is="sub ? 'div' : 'section'"
    :role="sub ? 'group' : undefined"
    :aria-labelledby="headingId"
    class="flex flex-col gap-4"
  >
    <component
      :is="sub ? 'h3' : 'h2'"
      :id="headingId"
      class="text-highlighted"
      :class="sub ? 'text-xl' : 'text-2xl'"
    >
      Who it goes to
    </component>
    <p v-if="!recipients.length" class="text-muted">
      Nobody in the family has the gazette by post paid for them yet.
    </p>
    <template v-else>
      <p class="text-muted">
        Each person ticked gets a copy, posted to the address on file for them. Someone with no
        address on file adds one on
        <ULink :to="`/room/${familyId}/gazette/post`" class="underline underline-offset-4"
          >the gazette by post page</ULink
        ><template v-if="mayAdd">, or you can add it for them below</template>, and it can go to
        them once there is one.
      </p>
      <UCheckboxGroup v-model="recipientIds" :items="choices" legend="Post it to" />
      <PrintTypeAddresses :family-id="familyId" :recipients="recipients" @saved="emit('saved')" />
      <p v-if="short" class="text-muted">
        The family can post this issue to {{ printCount(places, 'more person', 'more people') }}.
      </p>
    </template>
  </component>
</template>
