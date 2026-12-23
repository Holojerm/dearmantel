import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

import { GIFT_TROUBLES } from '../../shared/utils/gift-troubles'

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID())

const timestamps = {
  createdAt: integer('created_at', { mode: 'timestamp' })
    .$defaultFn(() => new Date())
    .notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp' })
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date())
    .notNull(),
}

// A person's own postal address: one each, whichever family. It is where a
// gazette paid for them is posted, and the return address on a gazette they
// post. They may have typed it, or a family member paying for their gazette
// typed it when they had none; either way it is theirs, only they are shown
// it, and only they can change it. Others in the family see their name and
// state. The kind is `return` because it began as the return address alone;
// `household` rows (an address typed per household) are no longer written.
// A row is deleted when its person removes it or deletes their account, and
// PRINT_ADDRESS_DAYS after it was last saved or posted with, unless a gazette
// is paid for them (print-extensions.ts).
export const printAddresses = sqliteTable(
  'print_addresses',
  {
    id: id(),
    userId: text('user_id').notNull(),
    kind: text('kind', { enum: ['household', 'return'] }).notNull(),
    // Null on a person's address. Set only on old `household` rows.
    familyId: text('family_id'),
    name: text('name').notNull(),
    line1: text('line1').notNull(),
    line2: text('line2'),
    city: text('city').notNull(),
    state: text('state').notNull(),
    zip: text('zip').notNull(),
    // Who typed it, when that was someone paying for this person's gazette and
    // this person has not saved one themself since. Null: the person's own.
    // See print-addresses.ts for who may read and replace it.
    typedBy: text('typed_by'),
    // Last time a gazette was posted with it. Null until the first.
    usedAt: integer('used_at', { mode: 'timestamp' }),
    ...timestamps,
  },
  (table) => [
    index('print_addresses_user_idx').on(table.userId, table.kind),
    // One address a person, whoever typed it.
    uniqueIndex('print_addresses_person_idx')
      .on(table.userId)
      .where(sql`${table.kind} = 'return'`),
  ],
)

// One gazette on its way to one household, from proof to the post. It names
// the issue and the member it goes to, and holds no photo, caption or address: the proof is a file under
// `print/<family>/` that is deleted once posted, or after a day.
export const printOrders = sqliteTable(
  'print_orders',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    issueId: text('issue_id').notNull(),
    // Null once that person deletes their account.
    userId: text('user_id'),
    // Unused since migration 0028, when an order stopped pointing at a typed
    // address; dropped with the old household columns.
    householdId: text('household_id'),
    // The member it is posted to. Null once they delete their account.
    recipientId: text('recipient_id'),
    // A hash of the household's address, set while a copy is with the printer
    // or posted, so the same issue cannot go to the same address twice.
    addressKey: text('address_key'),
    proofKey: text('proof_key'),
    pageCount: integer('page_count').notNull(),
    // What the sheets after the gazette said when the proof was made
    // (gazette-sheets.ts). Null on a copy with none.
    sheets: text('sheets', { mode: 'json' }).$type<string[]>(),
    status: text('status', {
      enum: ['proof', 'sending', 'printing', 'posted', 'returned', 'stopped'],
    }).notNull(),
    provider: text('provider').notNull(),
    providerId: text('provider_id'),
    // False when the provider's test key took it: proofed, never printed.
    live: integer('live', { mode: 'boolean' }).notNull().default(false),
    sentAt: integer('sent_at', { mode: 'timestamp' }),
    // Until this instant the printer has not started and it can be stopped.
    stoppableUntil: integer('stoppable_until', { mode: 'timestamp' }),
    // The day the post office is expected to deliver it, 'YYYY-MM-DD'.
    expectedOn: text('expected_on'),
    postedAt: integer('posted_at', { mode: 'timestamp' }),
    checkedAt: integer('checked_at', { mode: 'timestamp' }),
    ...timestamps,
  },
  (table) => [
    index('print_orders_family_idx').on(table.familyId, table.issueId),
    index('print_orders_user_idx').on(table.userId),
    index('print_orders_recipient_idx').on(table.recipientId),
    uniqueIndex('print_orders_once_idx').on(table.familyId, table.issueId, table.addressKey),
  ],
)

// The note that goes ahead of a gazette given to someone, in the giver's own
// words, printed on one sheet. It is not one of Dear Mantel's letters: it is
// written to be printed, the page says it is not encrypted, and its words are
// readable here until it is posted (AGENTS.md names this one exception). We hold
// it until its day and hand it to the printer then. It is due once the giver has
// read the pages and approved them, and the gazette they gave is paid for,
// which is asked at the hand-off and never copied here (gift-handoff.ts). The
// words, the photo and the file are deleted once it is handed over, and what is
// left is what is left of a gazette: who, when, and the printer's reference.
export const giftNotes = sqliteTable(
  'gift_notes',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    // Null once that person deletes their account.
    giverId: text('giver_id'),
    // A member, or someone who only gets post (`room_post_people`).
    recipientId: text('recipient_id'),
    // The household it goes ahead of, once it is paid for. It names the household
    // and not the subscription, which changes when someone takes over paying.
    householdId: text('household_id'),
    greeting: text('greeting').notNull().default(''),
    words: text('words').notNull().default(''),
    signed: text('signed').notNull().default(''),
    photoId: text('photo_id'),
    // The day the giver needs it by, 'YYYY-MM-DD'. Null: as soon as it can.
    arriveBy: text('arrive_by'),
    // The day it goes to the printer, in California, set when it is approved.
    postOn: text('post_on'),
    status: text('status', {
      enum: ['draft', 'approved', 'sending', 'printing', 'posted', 'returned', 'stopped', 'failed'],
    }).notNull(),
    proofKey: text('proof_key'),
    // When the giver opened the pages as they are now. Making them again clears it.
    readAt: integer('read_at', { mode: 'timestamp' }),
    // Stands for the address across every family (`placeKey`), from the hand-off
    // until it is stopped: nobody is sent note after note.
    addressKey: text('address_key'),
    provider: text('provider').notNull(),
    providerId: text('provider_id'),
    live: integer('live', { mode: 'boolean' }).notNull().default(false),
    // The first try at the hand-off. The printer remembers a key for a day, so
    // it is not tried again after that (gift-handoff.ts).
    firstTriedAt: integer('first_tried_at', { mode: 'timestamp' }),
    sentAt: integer('sent_at', { mode: 'timestamp' }),
    stoppableUntil: integer('stoppable_until', { mode: 'timestamp' }),
    expectedOn: text('expected_on'),
    postedAt: integer('posted_at', { mode: 'timestamp' }),
    checkedAt: integer('checked_at', { mode: 'timestamp' }),
    // Why it was not posted or came back, and when the giver was written to.
    trouble: text('trouble', { enum: GIFT_TROUBLES }),
    toldAt: integer('told_at', { mode: 'timestamp' }),
    ...timestamps,
  },
  (table) => [
    // One note from a giver to a person, in a family, until the household it
    // went ahead of is gone (gift-purge.ts).
    uniqueIndex('gift_notes_one_idx').on(table.familyId, table.giverId, table.recipientId),
    index('gift_notes_place_idx').on(table.addressKey),
    index('gift_notes_status_idx').on(table.status, table.postOn),
    index('gift_notes_giver_idx').on(table.giverId),
    index('gift_notes_recipient_idx').on(table.recipientId),
  ],
)

// Addresses whose people asked us not to post to them again: the code made from
// the address (`placeKey`), never the address. Checked before a note or a gazette
// is handed to the printer, whoever sends it and from whichever family.
export const postRefusals = sqliteTable('post_refusals', {
  addressKey: text('address_key').primaryKey(),
  createdAt: integer('created_at', { mode: 'timestamp' })
    .$defaultFn(() => new Date())
    .notNull(),
})

export type GiftNoteRow = typeof giftNotes.$inferSelect
export type PrintAddressRow = typeof printAddresses.$inferSelect
export type PrintOrderRow = typeof printOrders.$inferSelect
