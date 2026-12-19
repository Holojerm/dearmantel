<script setup lang="ts">
// The one step that puts gazettes on paper. It names every copy that goes and
// who gets it, and every one that does not and why, so nothing is posted that
// was not read and nobody posts by pressing twice. Who gets it is a name and
// a state: their address is theirs to see.
import { gazetteAddressNote } from '#layers/room/shared/utils/room-gazette-post'

const props = defineProps<{
  /** "November 2026" */
  label: string
  /** Each copy that goes: whose it is, as this page says it. */
  going: { id: string; name: string; pages: string; addressState: string | null }[]
  /** Copies with a proof that has not been opened: they stay behind. */
  unread: string[]
  returnName: string
  /** The printer has a test key: it makes a proof and stops there. */
  test: boolean
}>()
const emit = defineEmits<{ post: [] }>()
const open = defineModel<boolean>('open', { required: true })
const one = computed(() => props.going.length === 1)
</script>

<template>
  <UModal
    v-model:open="open"
    :title="one ? 'Print and post this gazette' : 'Print and post these gazettes'"
    :description="`This is the step that puts ${one ? 'it' : 'them'} on paper.`"
  >
    <template #body>
      <div class="flex flex-col gap-4">
        <p class="text-default">
          The {{ label }} gazette will be printed and posted First Class to:
        </p>
        <ul class="flex flex-col gap-3">
          <li
            v-for="copy in going"
            :key="copy.id"
            class="rounded-md border border-default p-3 text-default"
          >
            <span class="text-highlighted">{{ copy.name }}</span>, {{ copy.pages }},
            {{ gazetteAddressNote(copy.addressState) }}
          </li>
        </ul>
        <p v-if="unread.length" class="text-default">
          Not posted this time, because
          {{ unread.length === 1 ? 'its proof has' : 'their proofs have' }} not been opened:
          {{ unread.join('; ') }}.
        </p>
        <p class="text-sm text-muted">
          Each copy goes to the address on file now, and each envelope names {{ returnName }} as who
          sent it. Lob, a printing company in the United States, receives each gazette and the
          addresses. Once a gazette is printed it cannot be changed or called back.
        </p>
        <p v-if="test" class="text-sm text-muted">
          The printer is in test mode, so this time it makes its own proofs and stops there.
        </p>
        <div class="flex flex-wrap gap-3">
          <UButton @click="emit('post')">
            {{ one ? 'Print and post it' : 'Print and post them' }}
          </UButton>
          <UButton variant="ghost" color="neutral" @click="open = false">Not yet</UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
