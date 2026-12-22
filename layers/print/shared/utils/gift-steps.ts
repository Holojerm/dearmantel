// Giving the gazette, one step at a time. Where someone is is worked out from
// what is saved and never remembered on its own, so a closed tab, the way back
// from Stripe or a refund always opens on the step that is really next.

import type { GiftNoteStatus, GiftPerson, GiftView } from './gift-types'

/** In order. `placed` is the end: there is nothing left to do. */
export const GIFT_STEPS = ['who', 'where', 'from', 'words', 'pages', 'pay', 'placed'] as const
export type GiftStep = (typeof GIFT_STEPS)[number]

/** With the printer, or on its way there: the words are gone and nothing can be changed. */
const GONE: GiftNoteStatus[] = ['sending', 'printing', 'posted', 'returned']

/** Who can still be given the gazette by this person, or is being. */
export const giftable = (view: GiftView): GiftPerson[] =>
  view.people.filter((person) => person.gazette !== 'theirs')

export function giftStep(view: GiftView, personId: string | null): GiftStep {
  const person = giftable(view).find((one) => one.id === personId)
  if (!person) return 'who'
  const note = view.notes[person.id]
  if (note && GONE.includes(note.status)) return 'placed'
  if (!person.addressState) return 'where'
  if (!view.myAddress) return 'from'
  if (!note?.words.words) return 'words'
  if (note.status !== 'approved') return 'pages'
  return person.gazette === 'mine' ? 'placed' : 'pay'
}

/** Steps already answered, which can be opened again to change them. */
export const giftStepsBefore = (step: GiftStep): GiftStep[] =>
  step === 'placed' ? [] : GIFT_STEPS.slice(0, GIFT_STEPS.indexOf(step))
