<script setup lang="ts">
// Where each posted copy of this gazette has got to, said in days. Shown only
// to the person who posted it.
import type { PrintOrderView } from '../../../shared/utils/print-types'

defineProps<{ orders: PrintOrderView[]; busy?: boolean }>()
const emit = defineEmits<{ stop: [id: string] }>()

const now = useState('print-orders-now', () => Date.now())
const day = (at: string) =>
  new Date(at).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
// 'YYYY-MM-DD' names a day, not an instant: read it at noon so it stays that day.
const date = (on: string) => day(`${on}T12:00:00Z`)
// With a test key the printer makes a proof and stops there.
const test = (order: PrintOrderView) => !order.live && order.status !== 'stopped'
const to = (order: PrintOrderView) => order.recipientName ?? 'someone no longer in the family'
const stoppable = (order: PrintOrderView) =>
  order.status === 'printing' &&
  !!order.stoppableUntil &&
  new Date(order.stoppableUntil).getTime() > now.value
</script>

<template>
  <ul class="flex flex-col gap-3">
    <li
      v-for="order in orders"
      :key="order.id"
      class="flex flex-col gap-2 rounded-md border border-default p-4"
    >
      <p class="text-default">
        <template v-if="test(order)">
          A test copy for {{ to(order) }} went to the printer<template v-if="order.sentAt">
            on {{ day(order.sentAt) }}</template
          >. The printer made a proof, and nothing is printed or posted.
        </template>
        <template v-else-if="order.status === 'posted' && order.postedAt">
          Posted on {{ day(order.postedAt) }} to {{ to(order) }}.
        </template>
        <template v-else-if="order.status === 'returned'">
          The copy for {{ to(order) }} came back. The post office could not deliver it and returned
          it to your return address.
        </template>
        <template v-else-if="order.status === 'stopped'">
          The copy for {{ to(order) }} was stopped before it was printed.
        </template>
        <template v-else-if="order.status === 'sending'">
          The copy for {{ to(order) }} is on its way to the printer.
        </template>
        <template v-else>
          With the printer for {{ to(order)
          }}<template v-if="order.sentAt"> since {{ day(order.sentAt) }}</template>. It will be
          printed and posted.
        </template>
        <template
          v-if="
            order.live &&
            order.expectedOn &&
            (order.status === 'printing' || order.status === 'posted')
          "
        >
          The post office expects to deliver it by {{ date(order.expectedOn) }}.
        </template>
      </p>
      <div v-if="stoppable(order)" class="flex flex-wrap items-center gap-3">
        <UButton color="neutral" variant="outline" :loading="busy" @click="emit('stop', order.id)">
          Stop this copy
        </UButton>
        <p class="text-sm text-muted">
          The printer has not started. After that it cannot be stopped.
        </p>
      </div>
    </li>
  </ul>
</template>
