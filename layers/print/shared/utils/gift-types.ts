// What the gift note's page and routes pass between them.

import { z } from 'zod'

import type { LocalDate } from '#layers/post/shared/utils/calendar'
import type { GazettePlan } from '#layers/room/shared/utils/room-gazette-post'

import { giftFits, GIFT_GREETING_MAX, GIFT_SIGNED_MAX, GIFT_WORDS_MAX } from './gift-layout'
import type { GiftTrouble } from './gift-troubles'
import type { LetterPlan } from './letter-days'
import { PRINT_NAME_MAX, type PrintMode, type SavedAddress } from './print-types'

const oneLine = (max: number, message: string) =>
  z
    .string()
    .trim()
    .min(1, message)
    .max(max)
    .regex(/^[^\n\r]*$/, 'Keep it to one line.')

/** The name for the envelope of someone who has no account. */
export const postPersonSchema = z.object({
  // It is printed in emails to the rest of the family, so it follows the rules
  // of a display name (layers/letters): nothing that reads as a link.
  name: oneLine(PRINT_NAME_MAX, 'Write their name.')
    .regex(/^[\p{L}\p{M}][\p{L}\p{M}\p{N} .,'’-]*$/u, 'Use letters, spaces and simple punctuation')
    .refine((value) => !/\.[\p{L}\p{N}]/u.test(value), 'Put a space after a full stop'),
})

export const giftWordsSchema = z.object({
  greeting: oneLine(GIFT_GREETING_MAX, 'Write how it starts, like "Dear Mom,".'),
  words: z
    .string()
    .trim()
    .min(1, 'Write a few words.')
    .max(GIFT_WORDS_MAX)
    .transform((words) => words.replace(/\r\n?/g, '\n'))
    .refine(giftFits, 'That is more than fits on the page. Take out a line or two.'),
  signed: oneLine(GIFT_SIGNED_MAX, 'Sign it the way they know you.'),
  photoId: z.string().uuid().nullable(),
})
export type GiftWords = z.infer<typeof giftWordsSchema>

export const giftDaySchema = z.object({
  arriveBy: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
})

/** How long a note is kept when the gazette is not paid for, and once it is stopped or cannot go. */
export const GIFT_UNPAID_DAYS = 14
export const GIFT_SETTLED_DAYS = 30

export type GiftNoteStatus =
  | 'draft'
  | 'approved'
  | 'sending'
  | 'printing'
  | 'posted'
  | 'returned'
  | 'stopped'
  | 'failed'

/** A gift note as its giver sees it. Nobody else in the family is told of it. */
export interface GiftNoteView {
  id: string
  status: GiftNoteStatus
  /** The words, while we still hold them: they are deleted once it is handed over. */
  words: GiftWords
  arriveBy: LocalDate | null
  /** True once there are pages to read, and once the giver has opened them. */
  made: boolean
  read: boolean
  /** The days as they stand now, before it is handed over. */
  plan: LetterPlan
  live: boolean
  stoppableUntil: string | null
  expectedOn: string | null
  sentAt: string | null
  postedAt: string | null
  trouble: GiftTrouble | null
}

export interface GiftPerson {
  id: string
  name: string
  /** Has no account: they only get post. */
  postOnly: boolean
  addressState: string | null
  /** The address this person typed for them, while it is theirs to correct. */
  typed: SavedAddress | null
  /**
   * The gazette by post, for them. `mine`: this person pays for it. `theirs`:
   * someone else in the family does. `none`: nobody yet.
   */
  gazette: 'none' | 'mine' | 'theirs'
}

/** Everything the gift page needs about one family. */
export interface GiftView {
  family: { id: string; name: string }
  mode: PrintMode
  /** What it would cost to give it. Empty when it is not for sale. */
  plans: GazettePlan[]
  /** True when `plans` are the lower prices of a further household. */
  further: boolean
  people: GiftPerson[]
  /** This person's own notes, by who they are to. */
  notes: Record<string, GiftNoteView>
  myAddress: SavedAddress | null
  myName: string
  days: { first: LocalDate; last: LocalDate; mothersDay: LocalDate; mothersDaySafe: LocalDate }
}
