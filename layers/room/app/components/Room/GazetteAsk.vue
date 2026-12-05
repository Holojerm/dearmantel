<script setup lang="ts">
// The person who pays for a household asks someone else in the family to pay
// for it instead. One email, with one button to this page. Nothing changes
// unless that person presses "Pay for this myself" and pays.
const props = defineProps<{
  familyId: string
  householdId: string
  /** The other people in the family. */
  members: { id: string; name: string }[]
  /** The day what is paid for runs out, as it is written on the page. */
  day: string | null
}>()

const open = ref(false)
const member = ref<string | undefined>(props.members[0]?.id)
const busy = ref(false)
const failure = ref<string | null>(null)
const asked = ref<string | null>(null)

const choices = computed(() =>
  props.members.map((person) => ({ value: person.id, label: person.name })),
)
const name = computed(() => props.members.find((person) => person.id === member.value)?.name)

async function ask() {
  if (!member.value) return
  busy.value = true
  failure.value = null
  try {
    await $fetch(`/api/room/${props.familyId}/post/${props.householdId}/ask`, {
      method: 'POST',
      body: { member: member.value },
    })
    asked.value = name.value ?? null
    open.value = false
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <p v-if="asked" class="text-toned" role="status">
      We emailed {{ asked }}. Nothing changes unless they pay.
    </p>
    <UButton
      v-if="!open"
      class="self-start"
      color="neutral"
      variant="outline"
      @click="((open = true), (asked = null))"
    >
      Ask someone else to pay
    </UButton>
    <form v-else class="flex flex-col gap-3" @submit.prevent="ask">
      <UFormField
        label="Who to ask"
        :name="`ask-${householdId}`"
        :help="`They get one email with a button. If they pay, they pay from ${day ?? 'the day this is paid until'}: you are charged nothing more, and nothing is refunded. You are told by email, and either of you can undo it before that day.`"
      >
        <USelect v-model="member" :items="choices" class="w-full sm:w-64" />
      </UFormField>
      <UAlert v-if="failure" color="error" variant="subtle" :description="failure" />
      <div class="flex flex-wrap gap-3">
        <UButton type="submit" :loading="busy" :disabled="!member">
          Ask {{ name ?? 'them' }} to pay
        </UButton>
        <UButton color="neutral" variant="ghost" :disabled="busy" @click="open = false">
          Do not ask
        </UButton>
      </div>
    </form>
  </div>
</template>
