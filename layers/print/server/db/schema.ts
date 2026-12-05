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

// Postal addresses a person typed in: households a gazette goes to (one
// family each) and their own return address (no family). Only that person is
// ever shown them. A row is deleted 90 days after it was last posted with
// (print-retention.ts), when they remove it, and with their account.
export const printAddresses = sqliteTable(
  'print_addresses',
  {
    id: id(),
    userId: text('user_id').notNull(),
    kind: text('kind', { enum: ['household', 'return'] }).notNull(),
    // Null for a return address: it is the person's, whichever family they post for.
    familyId: text('family_id'),
    name: text('name').notNull(),
    line1: text('line1').notNull(),
    line2: text('line2'),
    city: text('city').notNull(),
    state: text('state').notNull(),
    zip: text('zip').notNull(),
    // Last time a gazette was posted with it. Null until the first.
    usedAt: integer('used_at', { mode: 'timestamp' }),
    ...timestamps,
  },
  (table) => [index('print_addresses_user_idx').on(table.userId, table.kind)],
)

// One gazette on its way to one household, from proof to the post. It names
// the issue and holds no photo, caption or address: the proof is a file under
// `print/<family>/` that is deleted once posted, or after a day.
export const printOrders = sqliteTable(
  'print_orders',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    issueId: text('issue_id').notNull(),
    // Null once that person deletes their account.
    userId: text('user_id'),
    // Null once the address has been deleted.
    householdId: text('household_id'),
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
    uniqueIndex('print_orders_once_idx').on(table.familyId, table.issueId, table.addressKey),
  ],
)

export type PrintAddressRow = typeof printAddresses.$inferSelect
export type PrintOrderRow = typeof printOrders.$inferSelect
