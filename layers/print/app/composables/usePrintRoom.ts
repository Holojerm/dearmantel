// One room's gazette on its way to paper: what is chosen, who it goes to, the
// proof, and the hand-off. The room's own posting page and the page that
// posts for every room both run on this, so neither can do what the other
// may not. Every step is the room's own route, with the server's checks.

import { gazetteCaption, gazetteStops } from '../../shared/utils/gazette-copy'
import { layoutGazette } from '../../shared/utils/gazette-layout'
import type {
  GazettePageChoice,
  GazettePhotoEdits,
  GazettePostView,
  GazetteWords,
  ProofView,
} from '../../shared/utils/print-types'

const NO_WORDS: GazetteWords = { greeting: '', afterword: '' }

/**
 * Two ways to put a copy together. Quickly is every photo of the month as the
 * album has it, with a line under the masthead if they want one: a few
 * minutes. The fuller one adds choosing the photos, changing what is written
 * under each, and more words on the back. Choosing quickly again keeps the
 * fuller work here, unprinted, so choosing it back brings it all back.
 */
export const gazetteStyleChoices = [
  {
    value: 'quick',
    label: 'Quickly',
    description:
      'Every photo of the month, oldest first, with its caption and the day it was taken. Add a line at the top if you like.',
  },
  {
    value: 'full',
    label: 'As a fuller newsletter',
    description:
      'Choose the photos and their order, change what is written under each, and add a few words on the back.',
  },
] as const
export type GazetteStyle = (typeof gazetteStyleChoices)[number]['value']

/**
 * What the person has written for this month's copies, kept in this tab so a
 * reload or a second household does not lose it. Nothing of it is sent until
 * a proof is made, and it is gone when the tab is closed.
 */
interface CopyDraft {
  style: GazetteStyle
  edits: GazettePhotoEdits
  words: Record<string, GazetteWords>
}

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
  /** Captions, days and names changed for this month's copies, by photo. */
  const edits = ref<GazettePhotoEdits>({})
  /** The words for each household, by the member it goes to. */
  const wordsByRecipient = ref<Record<string, GazetteWords>>({})
  const style = ref<GazetteStyle>('quick')

  const draftKey = `dearmantel:gazette-copy:${familyId}:${issueId}`
  onMounted(() => {
    try {
      const saved = sessionStorage.getItem(draftKey)
      if (!saved) return
      const draft = JSON.parse(saved) as Partial<CopyDraft>
      if (draft.style === 'full') style.value = 'full'
      if (draft.edits && typeof draft.edits === 'object') edits.value = draft.edits
      if (draft.words && typeof draft.words === 'object') wordsByRecipient.value = draft.words
    } catch {
      // A draft that cannot be read is started again.
    }
  })
  watch(
    [style, edits, wordsByRecipient],
    () => {
      try {
        const draft: CopyDraft = {
          style: style.value,
          edits: edits.value,
          words: wordsByRecipient.value,
        }
        sessionStorage.setItem(draftKey, JSON.stringify(draft))
      } catch {
        // Storage full or turned off: the page still works, it just forgets.
      }
    },
    { deep: true },
  )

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

  /** The words on the copy for whoever it goes to now. Each household has its own. */
  const words = computed<GazetteWords>({
    get: () => wordsByRecipient.value[recipientId.value ?? ''] ?? NO_WORDS,
    set: (value) => {
      if (!recipientId.value) return
      wordsByRecipient.value = { ...wordsByRecipient.value, [recipientId.value]: value }
    },
  })

  /** What is printed: the fuller choices only when that way was chosen. */
  const printing = computed(() => {
    const full = style.value === 'full'
    const photoIds = full ? chosen.value : photos.value.map((photo) => photo.id)
    return {
      photoIds,
      leadId: full ? leadId.value : null,
      // Only what is printed: a change to a photo left out stays here.
      edits: full
        ? Object.fromEntries(
            photoIds.flatMap((id) => (edits.value[id] ? [[id, edits.value[id]]] : [])),
          )
        : {},
      greeting: words.value.greeting,
      afterword: full ? words.value.afterword : '',
    }
  })

  const plan = computed(() => {
    const byId = new Map(photos.value.map((photo) => [photo.id, photo]))
    const { photoIds, edits: changed } = printing.value
    return layoutGazette({
      photos: photoIds
        .map((id) => byId.get(id))
        .filter((photo) => !!photo)
        .map((photo) => ({ ...photo, caption: gazetteCaption(photo, changed[photo.id]) })),
      leadId: printing.value.leadId,
      people: (view.value?.issue.places ?? []).map((person) => gazetteStops(person.stops)),
      maxPages: maxPages.value,
      greeting: printing.value.greeting,
      afterword: printing.value.afterword,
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
  // Compared as text, so a reload of the room's photos that prints the same
  // thing keeps the proof: the computed is a new object on every reload.
  const printingKey = computed(() => JSON.stringify(printing.value))
  watch([printingKey, maxPages, recipientId], () => {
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
            ...printing.value,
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
    style,
    printing,
    edits,
    words,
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
