<script setup lang="ts">
// For the owner: someone wrote to support and asked that nothing more be posted
// to their address. The server checks who is asking; this page only sends it.
import type { PostalAddress } from '../../../shared/utils/print-types'

definePageMeta({ middleware: 'auth' })
useSeo({ title: 'Stop post to an address', description: 'For support.', noindex: true })

const { busy, failure, run } = useInlineAction()
const refuse = ref(true)
const done = ref<string | null>(null)

async function send(address: PostalAddress) {
  done.value = null
  const stopping = refuse.value
  const worked = await run(() =>
    $fetch('/api/admin/print/refusals', {
      method: 'POST',
      body: { refuse: stopping, address },
    }),
  )
  if (worked) {
    done.value = stopping
      ? `Nothing more is posted to ${address.line1}, whoever sends it.`
      : `Post can go to ${address.line1} again.`
  }
}
</script>

<template>
  <div class="mx-auto flex max-w-xl flex-col gap-6 py-8 sm:py-12">
    <header class="flex flex-col gap-2">
      <h1 class="text-3xl text-highlighted">Stop post to an address</h1>
      <p class="text-toned">
        For someone who has written to us and wants no more post. It holds for every family. A
        gazette or a note that is waiting does not go, and one already with the printer still does.
      </p>
    </header>
    <URadioGroup
      v-model="refuse"
      legend="What they want"
      :items="[
        { value: true, label: 'No more post' },
        { value: false, label: 'Post again, after asking us to stop' },
      ]"
    />
    <FailureAlert :message="failure" />
    <UAlert v-if="done" color="neutral" variant="subtle" :description="done" />
    <PrintAddressForm
      name-label="Their name"
      :submit-label="refuse ? 'Stop post to this address' : 'Allow post to this address'"
      section="refusal"
      :busy="busy"
      @submit="send"
    />
    <WhoReads>
      Only you see this address. We keep a code made from it, not the address. Lob, the printer,
      gets it to check how the post office spells it.
    </WhoReads>
  </div>
</template>
