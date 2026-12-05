// What the print pages and routes pass between them, and the one address
// form both sides validate with.

import { z } from 'zod'

import type { RoomIssue } from '#layers/room/shared/utils/room-issue'

/** The printer posts within the United States, and needs a return address there. */
export const US_STATES = [
  ['AL', 'Alabama'],
  ['AK', 'Alaska'],
  ['AZ', 'Arizona'],
  ['AR', 'Arkansas'],
  ['CA', 'California'],
  ['CO', 'Colorado'],
  ['CT', 'Connecticut'],
  ['DE', 'Delaware'],
  ['DC', 'District of Columbia'],
  ['FL', 'Florida'],
  ['GA', 'Georgia'],
  ['HI', 'Hawaii'],
  ['ID', 'Idaho'],
  ['IL', 'Illinois'],
  ['IN', 'Indiana'],
  ['IA', 'Iowa'],
  ['KS', 'Kansas'],
  ['KY', 'Kentucky'],
  ['LA', 'Louisiana'],
  ['ME', 'Maine'],
  ['MD', 'Maryland'],
  ['MA', 'Massachusetts'],
  ['MI', 'Michigan'],
  ['MN', 'Minnesota'],
  ['MS', 'Mississippi'],
  ['MO', 'Missouri'],
  ['MT', 'Montana'],
  ['NE', 'Nebraska'],
  ['NV', 'Nevada'],
  ['NH', 'New Hampshire'],
  ['NJ', 'New Jersey'],
  ['NM', 'New Mexico'],
  ['NY', 'New York'],
  ['NC', 'North Carolina'],
  ['ND', 'North Dakota'],
  ['OH', 'Ohio'],
  ['OK', 'Oklahoma'],
  ['OR', 'Oregon'],
  ['PA', 'Pennsylvania'],
  ['PR', 'Puerto Rico'],
  ['RI', 'Rhode Island'],
  ['SC', 'South Carolina'],
  ['SD', 'South Dakota'],
  ['TN', 'Tennessee'],
  ['TX', 'Texas'],
  ['UT', 'Utah'],
  ['VT', 'Vermont'],
  ['VA', 'Virginia'],
  ['WA', 'Washington'],
  ['WV', 'West Virginia'],
  ['WI', 'Wisconsin'],
  ['WY', 'Wyoming'],
] as const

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
}

/** How many pages a gazette may run to. Two sheets unless the person asks for more. */
export const GAZETTE_PAGE_CHOICES = [4, 6, 8] as const
export type GazettePageChoice = (typeof GAZETTE_PAGE_CHOICES)[number]

export const proofRequestSchema = z.object({
  /** The photos to print, in order. The first of them leads unless `leadId` says otherwise. */
  photoIds: z.array(z.string().uuid()).max(120),
  leadId: z.string().uuid().nullable(),
  householdId: z.string().uuid(),
  maxPages: z.union([z.literal(4), z.literal(6), z.literal(8)]).default(4),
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
  /** Null once the address has been deleted. */
  householdId: string | null
  householdName: string | null
  sentAt: string | null
  stoppableUntil: string | null
  expectedOn: string | null
  postedAt: string | null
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
  mode: PrintMode
  households: SavedAddress[]
  returnAddress: SavedAddress | null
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
}
