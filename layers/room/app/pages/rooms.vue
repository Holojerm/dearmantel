<script setup lang="ts">
// The family rooms a person can open, closed families included: a closed
// family's photos stay where its members can still see and remove them. A
// family can be started here too; its members are invited where the server
// says, since the room does not hold invitations.
import type { RoomFamily } from '../../shared/utils/room-types'

definePageMeta({ middleware: 'auth' })

const route = useRoute()
const { data } = await useFetch<{ rooms: RoomFamily[] }>('/api/room')
const rooms = computed(() => data.value?.rooms ?? [])
// Someone in one family has one room, and "Room" in the navigation opens it.
// `?all` is the way back here from that room, to start another family.
const only = rooms.value.length === 1 ? rooms.value[0] : undefined
if (only && route.query.all === undefined) await navigateTo(`/room/${only.id}`, { replace: true })

const name = ref('')
const starting = ref(false)
const failure = ref<string | null>(null)

async function start() {
  starting.value = true
  failure.value = null
  try {
    const made = await $fetch<{ id: string; next: string }>('/api/room', {
      method: 'POST',
      body: { name: name.value },
    })
    await navigateTo(made.next)
  } catch (caught) {
    failure.value = apiErrorMessage(caught, 'That did not work. Try again.')
  } finally {
    starting.value = false
  }
}

useSeo({ title: 'Family rooms', description: 'The family rooms you are in.', noindex: true })
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-8 py-8 sm:py-12">
    <h1 class="text-3xl text-highlighted">Family rooms</h1>
    <RoomNotice />
    <p v-if="rooms.length === 0" class="text-muted">
      You are not in a family yet. Start one below, or accept an invitation from
      <ULink to="/people" class="underline">People</ULink>.
    </p>
    <ul v-else class="flex flex-col divide-y divide-default">
      <li v-for="room in rooms" :key="room.id" class="flex items-center justify-between gap-4 py-3">
        <div class="min-w-0">
          <p class="truncate text-highlighted">{{ room.name }}</p>
          <p v-if="room.closed" class="text-sm text-muted">Closed. Nothing new can be added.</p>
        </div>
        <UButton
          variant="outline"
          color="neutral"
          :to="`/room/${room.id}`"
          :aria-label="`Open the room of ${room.name}`"
        >
          Open
        </UButton>
      </li>
    </ul>
    <!-- From layers/print: the room does not know how a gazette is posted. -->
    <PrintAllRoomsLink v-if="rooms.length > 1" />

    <section aria-labelledby="start-heading" class="flex flex-col gap-3">
      <h2 id="start-heading" class="text-xl text-highlighted">
        {{ rooms.length ? 'Start another family' : 'Start a family' }}
      </h2>
      <p class="text-sm text-muted">
        A family has a room for its photos, and letters to it go to everyone in it. You invite its
        members next.
      </p>
      <UAlert
        v-if="failure"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :description="failure"
      />
      <form class="flex flex-col gap-3" @submit.prevent="start">
        <UFormField
          label="The family's name"
          name="family-name"
          help="As its members would say it: The Lees."
        >
          <UInput v-model="name" maxlength="40" size="lg" class="w-full" autocomplete="off" />
        </UFormField>
        <UButton
          type="submit"
          color="neutral"
          variant="outline"
          class="self-start"
          :loading="starting"
          :disabled="!name.trim()"
        >
          Start the family
        </UButton>
      </form>
    </section>
  </div>
</template>
