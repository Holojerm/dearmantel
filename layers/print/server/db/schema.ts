import { sql } from 'drizzle-orm'
import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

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

export type PrintAddressRow = typeof printAddresses.$inferSelect
export type PrintOrderRow = typeof printOrders.$inferSelect
