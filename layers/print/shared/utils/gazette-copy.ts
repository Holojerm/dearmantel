// The small lines of a gazette that are made from the room's records, worded
// once so the screen that plans a gazette and the page that is printed agree.

import type { RoomIssueStop } from '#layers/room/shared/utils/room-issue'
import type { RoomPhoto } from '#layers/room/shared/utils/room-types'

const day = (at: string) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' })

export const gazetteByline = (photo: Pick<RoomPhoto, 'uploaderName' | 'createdAt'>) =>
  `${photo.uploaderName ? `${photo.uploaderName}, ` : ''}${day(photo.createdAt)}`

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
