// Why a gift note was not posted, or came back.
//
// - `unread`: it is paid for, and its pages have not been read.
// - `address`: there is no address to post it to, or none to post it from.
// - `photo`: the photo on it has left the family's room.
// - `left`: the giver or the person it is for has left the family, or it is closed.
// - `unpaid`: the gazette was refunded, or cancelled before its time was up.
// - `taken`: a note has gone to that address already this month.
// - `refused`: we may not post to that address.
// - `printer`: the printer said no, or could not be reached for most of a day.
// - `returned`: the post office brought it back.
export const GIFT_TROUBLES = [
  'unread',
  'address',
  'photo',
  'left',
  'unpaid',
  'taken',
  'refused',
  'printer',
  'returned',
] as const
export type GiftTrouble = (typeof GIFT_TROUBLES)[number]
