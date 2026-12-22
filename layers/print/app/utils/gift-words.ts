// What the gift page says of its days and its troubles.

import type { LocalDate } from '#layers/post/shared/utils/calendar'

import type { GiftTrouble } from '../../shared/utils/gift-troubles'
import type { LetterPlan } from '../../shared/utils/letter-days'

/** "Thursday, April 22", as the reader's locale writes it. */
export const giftDay = (day: LocalDate): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })

export const giftWindow = (plan: Pick<LetterPlan, 'from' | 'to'>): string =>
  `between ${giftDay(plan.from)} and ${giftDay(plan.to)}`

/** What a day asked for comes to: said once, in plain words, and not as a promise. */
export function giftChance(plan: LetterPlan): string {
  if (plan.chance === 'safe') return `It should arrive ${giftWindow(plan)}.`
  if (plan.chance === 'likely') {
    return `It will probably arrive in time. A slow post would bring it after: ${giftWindow(plan)}.`
  }
  return `It will probably arrive after that day: ${giftWindow(plan)}. You can also print it at home and hand it over.`
}

export const GIFT_TROUBLE_WORDS: Record<GiftTrouble, (name: string) => string | null> = {
  // The step itself says it.
  unread: () => null,
  address: () =>
    'The note was due to go and an address was missing. Add it, and the note goes on the next working day.',
  photo: () =>
    'The photo you chose has left the family room, so the pages were deleted. Choose another, or none.',
  left: () =>
    'The note was not posted, because one of you had left the family or the family was closed.',
  unpaid: () => 'The note was not posted, because the gazette was refunded or ended early.',
  taken: () =>
    'The note was not posted. We post one note to an address in a month, and only a few for each giver. You can print it at home.',
  refused: (name) => `We cannot post to the address on file for ${name}.`,
  printer: () =>
    'The printer did not take the note. Say again that the pages are right to try once more, or print it at home.',
  returned: (name) =>
    `The note came back. Check the address for ${name}: a gazette would come back from it too.`,
}
