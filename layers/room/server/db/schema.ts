import { index, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID())

const createdAt = () =>
  integer('created_at', { mode: 'timestamp' })
    .$defaultFn(() => new Date())
    .notNull()

// Every row in the room names its family, and every read is scoped to it.
// Albums belong to the family: one outlives the member who made it, because
// other people's photos may be in it.
export const roomAlbums = sqliteTable(
  'room_albums',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    name: text('name').notNull(),
    // Null once that member deletes their account.
    createdBy: text('created_by'),
    createdAt: createdAt(),
  },
  (table) => [index('room_albums_family_idx').on(table.familyId, table.createdAt)],
)

// One row for a photo and its small copy, both under `room/<family>/`. The
// browser makes both, so the server never needs to resize an image.
export const roomPhotos = sqliteTable(
  'room_photos',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    // Null = in no album. Deleting an album leaves its photos here.
    albumId: text('album_id'),
    uploadedBy: text('uploaded_by').notNull(),
    storageKey: text('storage_key').notNull().unique(),
    thumbKey: text('thumb_key').notNull(),
    // Both files together, for the family's storage limit.
    sizeBytes: integer('size_bytes').notNull(),
    width: integer('width').notNull(),
    height: integer('height').notNull(),
    caption: text('caption'),
    createdAt: createdAt(),
  },
  (table) => [
    index('room_photos_family_idx').on(table.familyId, table.createdAt),
    index('room_photos_album_idx').on(table.albumId, table.createdAt),
    index('room_photos_uploader_idx').on(table.uploadedBy),
  ],
)

// Where a person says they are, said to one family. Someone in two families
// tells each one separately. It is a city they chose from the list, never a
// position from their device.
export const roomCheckins = sqliteTable(
  'room_checkins',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    userId: text('user_id').notNull(),
    cityName: text('city_name').notNull(),
    country: text('country').notNull(),
    lat: real('lat').notNull(),
    lng: real('lng').notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index('room_checkins_family_idx').on(table.familyId, table.userId, table.createdAt),
    index('room_checkins_user_idx').on(table.userId),
  ],
)

// A household the printed gazette is posted to: one row per paid subscription.
// One person pays; nobody else in the family is asked to. The address is here
// only to post the gazette, and the row is deleted when it is no longer needed
// (room-gazette-post.ts › purgeGazetteHouseholds). Whether the subscription is
// live is not stored here: it is read from billing's row for `billing_ref`.
export const roomGazetteHouseholds = sqliteTable(
  'room_gazette_households',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    paidBy: text('paid_by').notNull(),
    // The Stripe subscription (`sub_…`), which is also billing's ref for it.
    billingRef: text('billing_ref').notNull().unique(),
    recipient: text('recipient').notNull(),
    line1: text('line1').notNull(),
    line2: text('line2'),
    city: text('city').notNull(),
    region: text('region'),
    postalCode: text('postal_code').notNull(),
    country: text('country').notNull(),
    // What was bought, as the checkout route chose it: `monthly` or `yearly`,
    // and the Stripe price. Billing's row holds neither. Null on a household
    // from before these columns.
    plan: text('plan'),
    priceId: text('price_id'),
    // The renewal day the payer was last reminded of, so a yearly renewal is
    // announced once (room-gazette-renewal.ts).
    renewalRemindedFor: integer('renewal_reminded_for', { mode: 'timestamp' }),
    createdAt: createdAt(),
  },
  (table) => [
    index('room_gazette_households_family_idx').on(table.familyId),
    index('room_gazette_households_payer_idx').on(table.paidBy),
  ],
)

export type RoomGazetteHouseholdRow = typeof roomGazetteHouseholds.$inferSelect
export type RoomAlbumRow = typeof roomAlbums.$inferSelect
export type RoomPhotoRow = typeof roomPhotos.$inferSelect
