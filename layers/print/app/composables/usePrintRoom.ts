// One room's gazette on its way to paper: what is chosen, who it goes to, the
// proof, and the hand-off. The room's own posting page and the page that
// posts for every room both run on this, so neither can do what the other
// may not. Every step is the room's own route, with the server's checks.

import { gazetteStops } from '../../shared/utils/gazette-copy'
import { layoutGazette } from '../../shared/utils/gazette-layout'
import type { GazettePageChoice, GazettePostView, ProofView } from '../../shared/utils/print-types'

/** Why a room's gazette cannot go now. */
export type PrintRoomStop =
  | 'nothing'
  | 'not-open'
  | 'too-old'
  | 'posted'
  | 'full'
  | 'no-recipient'
  | 'no-address'
  | 'no-return-address'
  | 'printer-off'

export const printCount = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** `initial` is the room's posting view, fetched by the page so it is there when the page is drawn. */
export function usePrintRoom(familyId: string, issueId: string, initial: GazettePostView | null) {
  const base = `/api/print/${familyId}`
  const view = ref(initial)
  async function refresh() {
    try {
      view.value = await $fetch<GazettePostView>(`${base}/gazette/${issueId}`)
    } catch {
      // What was last known stays on the page; the server still decides each step.
    }
  }

  // This month's gazette and last month's can be posted, nothing older.
  const tooOld = computed(() => !!view.value && !view.value.postable.includes(issueId))
  // This month's is posted as it stands, before the room has laid it out to read.
  const unfinished = computed(() => view.value?.postable[0] === issueId)
  const photos = computed(() => view.value?.issue.months[0]?.photos ?? [])
  const chosen = ref(photos.value.map((photo) => photo.id))
  const leadId = ref<string | null>(null)
  const maxPages = ref<GazettePageChoice>(4)

  const gone = (id: string) =>
    (view.value?.orders ?? []).some(
      (order) => order.recipientId === id && order.status !== 'stopped',
    )
  // Who it goes to: a member, posted to at their own address, which this page
  // never holds. It starts on the first with an address this issue has not
  // gone to, so a second visit starts on what is left to do.
  function firstToPost() {
    const recipients = (view.value?.recipients ?? []).filter((person) => person.addressState)
    return (recipients.find((person) => !gone(person.id)) ?? recipients[0])?.id ?? null
  }
  const recipientId = ref<string | null>(firstToPost())
  const recipient = computed(
    () => view.value?.recipients.find((person) => person.id === recipientId.value) ?? null,
  )
  // An address added since (the person's own, say) makes someone choosable.
  watch(view, () => {
    if (!recipient.value?.addressState) recipientId.value = firstToPost()
  })

  const plan = computed(() => {
    const byId = new Map(photos.value.map((photo) => [photo.id, photo]))
    return layoutGazette({
      photos: chosen.value.map((id) => byId.get(id)).filter((photo) => !!photo),
      leadId: leadId.value,
      people: (view.value?.issue.places ?? []).map((person) => gazetteStops(person.stops)),
      maxPages: maxPages.value,
    })
  })
  const size = computed(
    () =>
      `${printCount(plan.value.pages.length, 'page', 'pages')} on ${printCount(plan.value.pages.length / 2, 'sheet', 'sheets')} of paper`,
  )

  const proof = ref<ProofView | null>(null)
  /** Set by the page when the person opens the proof. */
  const proofRead = ref(false)
  const busy = ref<'proof' | 'post' | 'stop' | null>(null)
  const failure = ref<string | null>(null)
  // A proof is of one choice of photos for one person. Change either and it is
  // no longer what would be printed.
  watch([chosen, leadId, maxPages, recipientId], () => {
    proof.value = null
  })
  watch(proof, () => {
    proofRead.value = false
  })

  const alreadyPosted = computed(() => !!recipientId.value && gone(recipientId.value))
  // The family's allowance for one issue, counted across everyone who posts.
  const full = computed(() => !!view.value && view.value.posted >= view.value.limit)
  const stopped = computed<PrintRoomStop | null>(() => {
    if (!view.value) return 'nothing'
    if (!view.value.allowed) return 'not-open'
    if (tooOld.value) return 'too-old'
    if (alreadyPosted.value) return 'posted'
    if (full.value) return 'full'
    if (view.value.mode === 'off') return 'printer-off'
    if (!view.value.recipients.length) return 'no-recipient'
    if (!recipient.value?.addressState) return 'no-address'
    if (!view.value.myAddress) return 'no-return-address'
    return null
  })

  async function act(step: 'proof' | 'post' | 'stop', request: () => Promise<string | null>) {
    busy.value = step
    failure.value = null
    try {
      failure.value = await request()
    } finally {
      busy.value = null
    }
    return failure.value === null
  }

  const makeProof = () =>
    act('proof', async () => {
      try {
        proof.value = await $fetch<ProofView>(`${base}/gazette/${issueId}/proof`, {
          method: 'POST',
          body: {
            photoIds: chosen.value,
            leadId: leadId.value,
            recipientId: recipientId.value,
            maxPages: maxPages.value,
          },
        })
        return null
      } catch (caught) {
        return apiErrorMessage(
          caught,
          'The proof could not be made. Wait a minute, then try again.',
        )
      }
    })

  const post = () =>
    act('post', async () => {
      let refused: unknown = null
      try {
        await $fetch(`${base}/orders/${proof.value?.orderId}/post`, { method: 'POST' })
      } catch (caught) {
        refused = caught
      }
      // The server's record decides, not the answer: a hand-off whose answer
      // was lost on the way back has still happened, and is never tried twice.
      await refresh()
      if (!refused || alreadyPosted.value) {
        proof.value = null
        return null
      }
      // A proof the server no longer holds has to be made again.
      if ((refused as { statusCode?: number }).statusCode === 404) proof.value = null
      return apiErrorMessage(
        refused,
        'The printer could not be reached. Nothing was posted. Try again.',
      )
    })

  const stop = (id: string) =>
    act('stop', async () => {
      try {
        await $fetch(`${base}/orders/${id}/stop`, { method: 'POST' })
        await refresh()
        return null
      } catch (caught) {
        return apiErrorMessage(caught, 'That did not work. Try again.')
      }
    })

  return {
    familyId,
    base,
    view,
    refresh,
    tooOld,
    unfinished,
    photos,
    chosen,
    leadId,
    maxPages,
    recipientId,
    recipient,
    plan,
    size,
    proof,
    proofRead,
    busy,
    failure,
    alreadyPosted,
    full,
    stopped,
    makeProof,
    post,
    stop,
  }
}
