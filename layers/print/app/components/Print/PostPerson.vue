<script setup lang="ts">
// Someone with no account who gets the gazette, to whoever added them or pays:
// their name on the page, and saying which member they are once they join.
import { postPersonSchema } from '../../../shared/utils/gift-types'
import { PRINT_NAME_MAX } from '../../../shared/utils/print-types'

const props = defineProps<{
  familyId: string
  person: { id: string; name: string }
  /** The other members of the family, any of whom they may be. */
  members: { id: string; name: string }[]
}>()
const emit = defineEmits<{ changed: [] }>()

const doing = ref<'name' | 'joined' | null>(null)
const state = reactive({ name: props.person.name })
const memberId = ref<string>()
const asked = ref<string | null>(null)
const { busy, failure, run } = useInlineAction()
const base = `/api/print/${props.familyId}/people/${props.person.id}`

async function rename() {
  const done = await run(() => $fetch(base, { method: 'PATCH', body: { name: state.name } }))
  if (!done) return
  doing.value = null
  emit('changed')
}
async function sayJoined() {
  const member = props.members.find((one) => one.id === memberId.value)
  if (!member) return
  const done = await run(() =>
    $fetch(`${base}/joined`, { method: 'POST', body: { member: member.id } }),
  )
  if (!done) return
  doing.value = null
  asked.value = member.name
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <p class="text-toned">
      {{ person.name }} has no account here. They get post, and are in nothing else of the family's.
    </p>
    <p v-if="asked" class="text-toned" role="status">
      {{ asked }} is asked on their own Gazette page whether that is them. Nothing changes until
      they say yes.
    </p>
    <div v-if="!doing" class="flex flex-wrap gap-x-6 gap-y-2">
      <UButton variant="link" color="neutral" class="p-0" @click="doing = 'name'">
        Change their name
      </UButton>
      <UButton
        v-if="members.length"
        variant="link"
        color="neutral"
        class="p-0"
        @click="doing = 'joined'"
      >
        They have joined the family
      </UButton>
    </div>
    <FailureAlert :message="failure" />
    <UForm
      v-if="doing === 'name'"
      :schema="postPersonSchema"
      :state="state"
      class="flex flex-col gap-3"
      @submit="rename"
    >
      <UFormField
        label="Their name in the family"
        name="name"
        help="The envelope has its own name, with the address."
      >
        <UInput v-model="state.name" :maxlength="PRINT_NAME_MAX" size="lg" class="w-full" />
      </UFormField>
      <div class="flex gap-3">
        <UButton type="submit" color="neutral" variant="outline" :loading="busy">
          Save the name
        </UButton>
        <UButton color="neutral" variant="ghost" @click="doing = null">Leave it</UButton>
      </div>
    </UForm>
    <form v-else-if="doing === 'joined'" class="flex flex-col gap-3" @submit.prevent="sayJoined">
      <URadioGroup
        v-model="memberId"
        legend="Which member are they?"
        :items="members.map(({ id, name }) => ({ value: id, label: name }))"
      />
      <p class="text-sm text-muted">
        They are asked first, and told only that you say so and the state the gazette goes to.
      </p>
      <div class="flex gap-3">
        <UButton
          type="submit"
          color="neutral"
          variant="outline"
          :loading="busy"
          :disabled="!memberId"
        >
          Ask them
        </UButton>
        <UButton color="neutral" variant="ghost" @click="doing = null">Leave it</UButton>
      </div>
    </form>
  </div>
</template>
