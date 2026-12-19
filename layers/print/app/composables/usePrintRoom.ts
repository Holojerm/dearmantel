// One room's gazette on its way to paper: what is chosen, the households
// ticked to get it, a proof of each one's copy, and the hand-off. No address
// is typed or shown here: a copy goes to the address on file. The room's own
// posting page and the page that posts for every room both run on this, so
// neither can do what the other may not. Every step is the room's own route,
// with the server's checks.

import { gazetteCaption, gazetteStops } from '../../shared/utils/gazette-copy'
import { layoutGazette, type GazettePlan } from '../../shared/utils/gazette-layout'
import type {
  GazettePageChoice,
  GazettePhotoEdits,
  GazettePostView,
  GazetteWords,
  PostRecipient,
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
 * reload does not lose it. Nothing of it is sent until
 * a proof is made, and it is gone when the tab is closed.
 */
interface CopyDraft {
  style: GazetteStyle
  edits: GazettePhotoEdits
  words: Record<string, GazetteWords>
  /** The members unticked: everyone it can go to is ticked until they are not. */
  without: string[]
}

/** One household's copy: what it prints, and how far it has got. */
export interface GazetteCopy {
  recipient: PostRecipient
  words: GazetteWords
  plan: GazettePlan
  proof: ProofView | null
  /** True once the person has opened the proof. A copy is posted only then. */
  proofRead: boolean
  step: 'proof' | 'post' | null
  failure: string | null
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
  const without = ref<string[]>([])

  const draftKey = `dearmantel:gazette-copy:${familyId}:${issueId}`
  onMounted(() => {
    try {
      const saved = sessionStorage.getItem(draftKey)
      if (!saved) return
      const draft = JSON.parse(saved) as Partial<CopyDraft>
      if (draft.style === 'full') style.value = 'full'
      if (draft.edits && typeof draft.edits === 'object') edits.value = draft.edits
      if (draft.words && typeof draft.words === 'object') wordsByRecipient.value = draft.words
      if (Array.isArray(draft.without)) without.value = draft.without
    } catch {
      // A draft that cannot be read is started again.
    }
  })
  watch(
    [style, edits, wordsByRecipient, without],
    () => {
      try {
        const draft: CopyDraft = {
          style: style.value,
          edits: edits.value,
          words: wordsByRecipient.value,
          without: without.value,
        }
        sessionStorage.setItem(draftKey, JSON.stringify(draft))
      } catch {
        // Storage full or turned off: the page still works, it just forgets.
      }
    },
    { deep: true },
  )

  // Who it can still go to: a member with an address on file whom this issue
  // has not gone to, whoever in the family posted it.
  const left = computed(() =>
    (view.value?.recipients ?? []).filter(
      (person) => person.addressState && !view.value?.postedTo.includes(person.id),
    ),
  )
  /** How many more households the family may post this issue to. */
  const places = computed(() =>
    view.value ? Math.max(0, view.value.limit - view.value.posted) : 0,
  )
  /** The members ticked: all of them to begin with, as far as the places go. */
  const recipientIds = computed<string[]>({
    get: () =>
      left.value
        .map((person) => person.id)
        .filter((id) => !without.value.includes(id))
        .slice(0, places.value),
    set: (ids) => {
      without.value = left.value.map((person) => person.id).filter((id) => !ids.includes(id))
    },
  })

  /** What every copy prints: the fuller choices only when that way was chosen. */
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
    }
  })
  // Each household's copy carries its own words.
  const wordsFor = (id: string) => wordsByRecipient.value[id] ?? NO_WORDS
  const printedWords = (id: string): GazetteWords => ({
    greeting: wordsFor(id).greeting,
    afterword: style.value === 'full' ? wordsFor(id).afterword : '',
  })
  function setWords(id: string, words: GazetteWords) {
    wordsByRecipient.value = { ...wordsByRecipient.value, [id]: words }
  }

  function layout(words: GazetteWords) {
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
      ...words,
    })
  }
  /** The gazette before anyone's words are on it. */
  const plan = computed(() => layout(NO_WORDS))
  const size = computed(
    () =>
      `${printCount(plan.value.pages.length, 'page', 'pages')} on ${printCount(plan.value.pages.length / 2, 'sheet', 'sheets')} of paper`,
  )

  // A proof is of one copy as it was asked for. It stands for as long as what
  // would be asked for now is the same, so changing one household's words
  // leaves the others' proofs alone.
  const proofs = ref<Record<string, { proof: ProofView; of: string; read: boolean }>>({})
  const request = (id: string) => ({
    ...printing.value,
    ...printedWords(id),
    recipientId: id,
    maxPages: maxPages.value,
  })
  const proofOf = (id: string) => {
    const made = proofs.value[id]
    return made?.of === JSON.stringify(request(id)) ? made : null
  }
  function readProof(id: string) {
    const made = proofs.value[id]
    if (made) made.read = true
  }

  const working = ref<{ step: 'proof' | 'post' | 'stop'; id: string } | null>(null)
  const busy = computed(() => working.value?.step ?? null)
  /** Why a household's copy was not proofed or posted, by member. */
  const failures = ref<Record<string, string>>({})
  /** Why a posted copy was not stopped. */
  const stopFailure = ref<string | null>(null)

  const copies = computed<GazetteCopy[]>(() =>
    left.value
      .filter((person) => recipientIds.value.includes(person.id))
      .map((recipient) => {
        const { id } = recipient
        const made = proofOf(id)
        const step = working.value?.id === id ? working.value.step : null
        return {
          recipient,
          words: wordsFor(id),
          plan: layout(printedWords(id)),
          proof: made?.proof ?? null,
          proofRead: made?.read ?? false,
          step: step === 'stop' ? null : step,
          failure: failures.value[id] ?? null,
        }
      }),
  )

  const stopped = computed<PrintRoomStop | null>(() => {
    if (!view.value) return 'nothing'
    if (!view.value.allowed) return 'not-open'
    if (tooOld.value) return 'too-old'
    if (!left.value.length && view.value.postedTo.length) return 'posted'
    // The family's allowance for one issue, counted across everyone who posts.
    if (!places.value) return 'full'
    if (view.value.mode === 'off') return 'printer-off'
    if (!view.value.recipients.length) return 'no-recipient'
    if (!left.value.length) return 'no-address'
    if (!view.value.myAddress) return 'no-return-address'
    return null
  })

  // One copy at a time: each proof is a browser printing a page, and a copy
  // that fails says so under its own name while the next one goes ahead.
  async function each(
    step: 'proof' | 'post',
    ids: string[],
    act: (id: string) => Promise<string | null>,
  ) {
    try {
      for (const id of ids) {
        working.value = { step, id }
        const { [id]: _last, ...others } = failures.value
        failures.value = others
        const failure = await act(id)
        if (failure) failures.value = { ...failures.value, [id]: failure }
      }
    } finally {
      working.value = null
    }
  }

  async function makeProof(id: string): Promise<string | null> {
    const body = request(id)
    const of = JSON.stringify(body)
    try {
      const proof = await $fetch<ProofView>(`${base}/gazette/${issueId}/proof`, {
        method: 'POST',
        body,
      })
      proofs.value = { ...proofs.value, [id]: { proof, of, read: false } }
      return null
    } catch (caught) {
      return apiErrorMessage(caught, 'The proof could not be made. Wait a minute, then try again.')
    }
  }

  async function postCopy(id: string): Promise<string | null> {
    const orderId = proofOf(id)?.proof.orderId
    if (!orderId) return null
    let refused: unknown = null
    try {
      await $fetch(`${base}/orders/${orderId}/post`, { method: 'POST' })
    } catch (caught) {
      refused = caught
    }
    // The server's record decides, not the answer: a hand-off whose answer
    // was lost on the way back has still happened, and is never tried twice.
    await refresh()
    const went = view.value?.orders.some((order) => order.id === orderId)
    // A proof that was posted, or that the server no longer holds, is done with.
    if (!refused || went || (refused as { statusCode?: number }).statusCode === 404) {
      const { [id]: _done, ...others } = proofs.value
      proofs.value = others
    }
    if (!refused || went) return null
    return apiErrorMessage(
      refused,
      'The printer could not be reached. Nothing was posted. Try again.',
    )
  }

  const toProof = computed(() => copies.value.filter((copy) => !copy.proof))
  const toPost = computed(() => copies.value.filter((copy) => copy.proof && copy.proofRead))
  const unread = computed(() => copies.value.filter((copy) => copy.proof && !copy.proofRead))
  const idsOf = (some: GazetteCopy[]) => some.map((copy) => copy.recipient.id)
  const makeProofs = (ids = idsOf(toProof.value)) => each('proof', ids, makeProof)
  const post = (ids = idsOf(toPost.value)) => each('post', ids, postCopy)

  async function stop(orderId: string) {
    working.value = { step: 'stop', id: orderId }
    stopFailure.value = null
    try {
      await $fetch(`${base}/orders/${orderId}/stop`, { method: 'POST' })
      await refresh()
    } catch (caught) {
      stopFailure.value = apiErrorMessage(caught, 'That did not work. Try again.')
    } finally {
      working.value = null
    }
  }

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
    recipientIds,
    places,
    setWords,
    plan,
    size,
    copies,
    toProof,
    toPost,
    unread,
    readProof,
    busy,
    stopFailure,
    stopped,
    makeProofs,
    post,
    stop,
  }
}
