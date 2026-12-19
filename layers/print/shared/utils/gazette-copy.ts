// The small lines of a gazette that are made from the room's records, worded
// once so the screen that plans a gazette and the page that is printed agree.

import { roomPhotoDay, type RoomIssueStop } from '#layers/room/shared/utils/room-issue'
import type { RoomPhoto } from '#layers/room/shared/utils/room-types'

import type { GazettePhotoEdit } from './print-types'

const day = (at: string) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })

type BylinePhoto = Pick<RoomPhoto, 'uploaderName' | 'createdAt' | 'takenOn'>

/** The day a copy prints under a photo, as 'YYYY-MM-DD', or null for the day it was added. */
export const gazetteTakenOn = (photo: Pick<RoomPhoto, 'takenOn'>, edit?: GazettePhotoEdit) =>
  edit?.takenOn !== undefined ? edit.takenOn : photo.takenOn

/**
 * The small line under a photo: who added it and the day it was taken, or
 * the day it was added when nobody knows. "Ann, 14 July".
 */
export function gazetteByline(photo: BylinePhoto, edit?: GazettePhotoEdit) {
  const when = roomPhotoDay(photo, gazetteTakenOn(photo, edit))
  const name = edit?.showName === false ? null : photo.uploaderName
  return name ? `${name}, ${when}` : when
}

/** What a copy prints under a photo: the album's caption, or the one written for this copy. */
export function gazetteCaption(photo: Pick<RoomPhoto, 'caption'>, edit?: GazettePhotoEdit) {
  if (edit?.caption === undefined) return photo.caption
  return edit.caption.trim() || null
}

/**
 * The back page's last line, for whoever picks up a household's copy rather
 * than for the family. No tracking tag: it is typed by hand, and a typed visit
 * already counts as a "direct" first touch landing on /gazette.
 */
export const gazetteColophon = (site: string) => ({
  ask: 'Want one for your family?',
  address: `${site}/gazette`,
})

export const gazetteStops = (stops: RoomIssueStop[]) =>
  stops.map((stop) => `${stop.city}, ${stop.country} from ${day(stop.at)}`).join(', then ')
