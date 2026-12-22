import { sql } from 'drizzle-orm'
import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'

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
    // The day it was taken, 'YYYY-MM-DD', as the camera recorded it and the
    // browser read it before redrawing the photo. Only the day: no hour, no
    // place. Null when the file had no record, and for photos from before
    // this column. The gazette dates a photo by it, or by `created_at`.
    takenOn: text('taken_on'),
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
// A household is a member of the family (`for_user`), never a typed address:
// each copy goes to that person's own saved address (layers/print ›
// print-addresses.ts), read when it is posted. One person pays; nobody else in
// the family is asked to. Whether the subscription is live is not stored here:
// it is read from billing's row for `billing_ref`. The row is deleted
// GAZETTE_HOUSEHOLD_KEPT_DAYS after its subscription ends
// (room-gazette-post.ts › purgeGazetteHouseholds).
export const roomGazetteHouseholds = sqliteTable(
  'room_gazette_households',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    paidBy: text('paid_by').notNull(),
    // The member it is posted to. Null once they delete their account.
    forUser: text('for_user'),
    // The Stripe subscription (`sub_…`), which is also billing's ref for it.
    billingRef: text('billing_ref').notNull().unique(),
    // From when Stripe's checkout asked for an address. Written blank since
    // migration 0028 and never read; dropped once norandel, which shares this
    // database, runs the code that stopped reading them.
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
    index('room_gazette_households_for_idx').on(table.forUser),
  ],
)

// Someone who gets the gazette by post and has no account: a grandmother it was
// given to. The id stands where an account's would in `for_user` and in
// print's tables, and in nothing else: they are no member, so they are in no
// list of the family, sign in to nothing and are sent no notice. The name is
// all we ask. See room-post-people.ts for who may add, rename or remove one.
export const roomPostPeople = sqliteTable(
  'room_post_people',
  {
    id: id(),
    familyId: text('family_id').notNull(),
    name: text('name').notNull(),
    // The member who added them. Null once that account is deleted, while
    // someone else pays for their gazette.
    addedBy: text('added_by'),
    // When someone last opened a checkout for their gazette. A page of Stripe's
    // can be paid for a day, so they are not deleted under it.
    checkoutAt: integer('checkout_at', { mode: 'timestamp' }),
    // The member someone says they have become, and once that member has said
    // yes, when. The row then stays only to say who they are now, for a payment
    // that was still on its way.
    joinedAs: text('joined_as'),
    joinedAt: integer('joined_at', { mode: 'timestamp' }),
    createdAt: createdAt(),
  },
  (table) => [
    index('room_post_people_family_idx').on(table.familyId),
    index('room_post_people_added_idx').on(table.addedBy),
  ],
)

// Someone else in the family taking over paying for a household
// (room-gazette-takeover.ts). The new payer's subscription exists from the
// checkout but first charges at `starts_at`, the moment the old payer's paid
// time ends; until then the household's row still names the old payer. A row
// is `scheduled`, then `done` (the household now names `to_user` and
// `billing_ref`) or `undone` (the new subscription was cancelled and nothing
// changed).
export const roomGazetteTakeovers = sqliteTable(
  'room_gazette_takeovers',
  {
    id: id(),
    householdId: text('household_id').notNull(),
    familyId: text('family_id').notNull(),
    fromUser: text('from_user').notNull(),
    // The old payer's subscription, to find this row when it ends.
    fromRef: text('from_ref').notNull(),
    toUser: text('to_user').notNull(),
    // The new payer's subscription (`sub_…`).
    billingRef: text('billing_ref').notNull().unique(),
    plan: text('plan').notNull(),
    priceId: text('price_id').notNull(),
    startsAt: integer('starts_at', { mode: 'timestamp' }).notNull(),
    // True when the old subscription was set to renew before this: undoing
    // turns its renewal back on. False leaves it ending as its payer chose.
    restoreRenewal: integer('restore_renewal', { mode: 'boolean' }).notNull(),
    state: text('state').notNull().default('scheduled'),
    createdAt: createdAt(),
    settledAt: integer('settled_at', { mode: 'timestamp' }),
  },
  (table) => [
    // One takeover waiting for a household at a time: a second checkout that
    // completes for the same household is refused by this index.
    uniqueIndex('room_gazette_takeovers_waiting_idx')
      .on(table.householdId)
      .where(sql`${table.state} = 'scheduled'`),
    index('room_gazette_takeovers_family_idx').on(table.familyId, table.state),
    index('room_gazette_takeovers_from_ref_idx').on(table.fromRef),
  ],
)

export type RoomGazetteHouseholdRow = typeof roomGazetteHouseholds.$inferSelect
export type RoomPostPersonRow = typeof roomPostPeople.$inferSelect
export type RoomGazetteTakeoverRow = typeof roomGazetteTakeovers.$inferSelect
export type RoomAlbumRow = typeof roomAlbums.$inferSelect
export type RoomPhotoRow = typeof roomPhotos.$inferSelect
