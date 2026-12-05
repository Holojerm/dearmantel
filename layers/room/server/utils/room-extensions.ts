// What the room adds to an account: a member's photos leave with them when
// they delete their account, files included, and are listed in their data
// export. Albums they made stay, since other people's photos may be in them.

import { and, count, desc, eq, ne, or } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { registerAccountContributor, registerPurgeContributor } from '#server/utils/extensions'

import { purgeGazetteTakeovers } from './room-gazette-handover'
import { purgeGazetteHouseholds } from './room-gazette-post'
import type { RoomStore } from './room-photos'
import { roomStore } from './room-store'

/** One photo in the data export: the row, not the picture. */
export interface AccountExportRoomPhoto {
  id: string
  familyId: string
  albumId: string | null
  caption: string | null
  sizeBytes: number
  createdAt: string
}

/** A household this person pays to have the gazette posted to. */
export interface AccountExportGazetteHousehold {
  id: string
  familyId: string
  recipient: string
  line1: string
  line2: string | null
  city: string
  region: string | null
  postalCode: string
  country: string
  /** `monthly` or `yearly`. */
  plan: string | null
  createdAt: string
}

declare module '#server/utils/extensions' {
  interface AccountExportSections {
    room: AccountExportRoomPhoto[]
    roomGazetteHouseholds: AccountExportGazetteHousehold[]
  }
}

export function registerRoomExtensions(store: Pick<RoomStore, 'remove'> = roomStore): void {
  const { roomPhotos, roomAlbums, roomCheckins, roomGazetteHouseholds, roomGazetteTakeovers } =
    tables
  const mine = (userId: string) => eq(roomPhotos.uploadedBy, userId)

  registerAccountContributor({
    key: 'room',
    async countForDeletion(db, userId) {
      const [row] = await db.select({ total: count() }).from(roomPhotos).where(mine(userId))
      return row?.total ?? 0
    },
    async beforeDeletion(db, userId) {
      const rows = await db
        .select({ storageKey: roomPhotos.storageKey, thumbKey: roomPhotos.thumbKey })
        .from(roomPhotos)
        .where(mine(userId))
      if (rows.length === 0) return
      try {
        await store.remove(rows.flatMap((row) => [row.storageKey, row.thumbKey]))
      } catch (error) {
        console.error(
          JSON.stringify({ kind: 'room_delete_files_failed', userId, error: String(error) }),
        )
      }
    },
    deletionStatements: (db, userId) => [
      db.delete(roomPhotos).where(mine(userId)),
      db.update(roomAlbums).set({ createdBy: null }).where(eq(roomAlbums.createdBy, userId)),
      db.delete(roomCheckins).where(eq(roomCheckins.userId, userId)),
    ],
    async exportSection(db, userId) {
      const rows = await db
        .select()
        .from(roomPhotos)
        .where(mine(userId))
        .orderBy(desc(roomPhotos.createdAt), desc(roomPhotos.id))
      return rows.map((row) => ({
        id: row.id,
        familyId: row.familyId,
        albumId: row.albumId,
        caption: row.caption,
        sizeBytes: row.sizeBytes,
        createdAt: row.createdAt.toISOString(),
      }))
    },
  })

  // The addresses a person pays to have the gazette posted to leave with them.
  // Billing cancels the subscription itself (`billing.cancelOnDeletion`).
  registerAccountContributor({
    key: 'roomGazetteHouseholds',
    // A takeover still waiting stays: billing cancels this person's
    // subscription, and Stripe saying so is what calls the takeover off for
    // the other person (room-gazette-handover.ts). It holds two account ids
    // and no address, and is purged with the rest once settled.
    deletionStatements: (db, userId) => [
      db.delete(roomGazetteHouseholds).where(eq(roomGazetteHouseholds.paidBy, userId)),
      db
        .delete(roomGazetteTakeovers)
        .where(
          and(
            ne(roomGazetteTakeovers.state, 'scheduled'),
            or(eq(roomGazetteTakeovers.fromUser, userId), eq(roomGazetteTakeovers.toUser, userId)),
          ),
        ),
    ],
    async exportSection(db, userId) {
      const rows = await db
        .select()
        .from(roomGazetteHouseholds)
        .where(eq(roomGazetteHouseholds.paidBy, userId))
        .orderBy(roomGazetteHouseholds.createdAt, roomGazetteHouseholds.id)
      return rows.map(
        ({
          paidBy: _payer,
          billingRef: _ref,
          priceId: _price,
          renewalRemindedFor: _reminded,
          createdAt,
          ...household
        }) => ({ ...household, createdAt: createdAt.toISOString() }),
      )
    },
  })

  // An address is kept only to post the gazette: gone some weeks after the
  // subscription ends (room-gazette-post.ts).
  registerPurgeContributor({ key: 'roomGazetteHouseholds', run: purgeGazetteHouseholds })
  registerPurgeContributor({ key: 'roomGazetteTakeovers', run: purgeGazetteTakeovers })
}
