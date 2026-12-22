// What the print pages and routes pass between them, and the one address
// form both sides validate with.

import { z } from 'zod'

import { isPhotoDay } from '#layers/room/shared/utils/photo-taken-on'
import type { RoomIssue } from '#layers/room/shared/utils/room-issue'
import { ROOM_CAPTION_MAX } from '#layers/room/shared/utils/room-types'
import { US_STATES } from '#layers/room/shared/utils/us-states'

const STATE_CODES = new Set<string>(US_STATES.map(([code]) => code))

/** The printer takes at most fifty characters of street address, both lines together. */
export const PRINT_STREET_MAX = 50
export const PRINT_NAME_MAX = 40

const line = (max: number) => z.string().trim().min(1).max(max)

export const postalAddressSchema = z
  .object({
    name: line(PRINT_NAME_MAX),
    line1: line(PRINT_STREET_MAX),
    line2: z
      .string()
      .trim()
      .max(PRINT_STREET_MAX)
      .nullish()
      .transform((value) => value || null),
    city: line(40),
    state: z
      .string()
      .trim()
      .toUpperCase()
      .refine((code) => STATE_CODES.has(code), 'Choose a state.'),
    zip: z
      .string()
      .trim()
      .regex(/^\d{5}(-\d{4})?$/, 'A ZIP code is five digits.'),
  })
  .refine((address) => address.line1.length + (address.line2?.length ?? 0) <= PRINT_STREET_MAX, {
    path: ['line2'],
    message: 'The two address lines together can be fifty characters at most.',
  })

export type PostalAddress = z.infer<typeof postalAddressSchema>
export interface SavedAddress extends PostalAddress {
  id: string
  /** True while someone else typed it and the person has not saved one themself. */
  typedForThem: boolean
}

/** How many pages a gazette may run to. Two sheets unless the person asks for more. */
export const GAZETTE_PAGE_CHOICES = [4, 6, 8] as const
export type GazettePageChoice = (typeof GAZETTE_PAGE_CHOICES)[number]

/** The words at the top of the front page of one copy, and on its back page. */
export const GAZETTE_GREETING_MAX = 240
export const GAZETTE_AFTERWORD_MAX = 600

/**
 * How one photo is printed in one copy, where the person posting it changed
 * it. Each part left out is as the room has it. It changes the printed copy
 * only: the album keeps its own caption and date.
 */
export const gazettePhotoEditSchema = z.object({
  /** What is printed under it. Empty prints no caption. */
  caption: z.string().trim().max(ROOM_CAPTION_MAX).optional(),
  /** The day printed under it, 'YYYY-MM-DD'; null prints the day it was added. */
  takenOn: z
    .string()
    .refine((value) => isPhotoDay(value), 'Choose a real day.')
    .nullable()
    .optional(),
  /** False leaves out who added it, and prints the day alone. */
  showName: z.boolean().optional(),
})
export type GazettePhotoEdit = z.infer<typeof gazettePhotoEditSchema>
export type GazettePhotoEdits = Record<string, GazettePhotoEdit>

/** The words one copy carries for the household it goes to. Empty prints none. */
export interface GazetteWords {
  greeting: string
  afterword: string
}

export const proofRequestSchema = z.object({
  /** The photos to print, in order. The first of them leads unless `leadId` says otherwise. */
  photoIds: z.array(z.string().uuid()).max(120),
  leadId: z.string().uuid().nullable(),
  /** The member it is posted to (print-recipients.ts). */
  recipientId: z.string().min(1).max(128),
  maxPages: z.union([z.literal(4), z.literal(6), z.literal(8)]).default(4),
  /** Captions, days and names changed for this copy, by photo id. */
  edits: z
    .record(z.string().uuid(), gazettePhotoEditSchema)
    .refine((edits) => Object.keys(edits).length <= 120, 'Too many photos.')
    .default({}),
  /** A few words for this household at the top of the front page. */
  greeting: z.string().trim().max(GAZETTE_GREETING_MAX).default(''),
  /** A few more on the back page, above where people said they were. */
  afterword: z.string().trim().max(GAZETTE_AFTERWORD_MAX).default(''),
})
export type ProofRequest = z.infer<typeof proofRequestSchema>

export type PrintOrderStatus = 'proof' | 'sending' | 'printing' | 'posted' | 'returned' | 'stopped'

/** One gazette on its way, as the person who posted it sees it. */
export interface PrintOrderView {
  id: string
  status: PrintOrderStatus
  /** False when the printer's test key took it: nothing is printed. */
  live: boolean
  pageCount: number
  /** The member it went to. Null once they deleted their account. */
  recipientId: string | null
  /** Their name in the family, or null when they are no longer in it. */
  recipientName: string | null
  sentAt: string | null
  stoppableUntil: string | null
  expectedOn: string | null
  postedAt: string | null
}

/** A member a gazette may be posted to, as the person posting sees them. */
export interface PostRecipient {
  id: string
  name: string
  /** The US state of their address (`OH`), or null when they have none on file. */
  addressState: string | null
  /**
   * Set only for someone who posts without paying, and never for themself:
   * they may type this member's address. `address` is the one they typed,
   * shown until the member saves their own, or null while there is none.
   */
  typing?: { address: SavedAddress | null }
}

/** `off`: no printer is set up. `test`: proofs only. `live`: paper and postage. */
export type PrintMode = 'off' | 'test' | 'live'

export interface GazettePostView {
  issue: RoomIssue
  /** False when this person may not post a gazette; the rest is then empty. */
  allowed: boolean
  /** The issues that may be posted now: this month's, then last month's. */
  postable: string[]
  /** How many households the family may post this issue to, and how many it has. */
  limit: number
  posted: number
  /** The members it has gone to, whoever in the family posted it. */
  postedTo: string[]
  mode: PrintMode
  /** Who it may be posted to, by name and state: never their address. */
  recipients: PostRecipient[]
  /** This person's own address, the return address. */
  myAddress: SavedAddress | null
  orders: PrintOrderView[]
}

/** What a page needs to offer posting, or to say why it cannot. */
export interface MayPostView {
  allowed: boolean
  /** This month's issue, then last month's. */
  postable: string[]
  /** Copies this person has posted of the issue asked about. */
  posted: number
}

/** A family room this person may post a gazette from. */
export interface PostRoom {
  id: string
  name: string
}

export interface PostRoomsView {
  rooms: PostRoom[]
  /** This month's issue, then last month's. */
  postable: string[]
}

export interface ProofView {
  orderId: string
  pageCount: number
  /** Photos that did not fit in the pages allowed. */
  leftOut: string[]
  /** Who is asked a question on a sheet of their own at the end. */
  asks: string[]
}
