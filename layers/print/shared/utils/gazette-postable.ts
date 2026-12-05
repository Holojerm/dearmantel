// Which gazettes may go by post: this month's, as it stands, and last
// month's. A subscription buys each month as it comes, not the ones before.

import { roomMonthOf } from '#layers/room/shared/utils/room-issue'

/** 'YYYY-MM' of this month, then of the one before it, by the calendar in UTC as the gazette counts it. */
export function postableGazetteIds(now: Date): [thisMonth: string, lastMonth: string] {
  const month = (back: number) =>
    roomMonthOf(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)))
  return [month(0), month(1)]
}

export const gazetteMayBePosted = (issueId: string, now: Date) =>
  postableGazetteIds(now).includes(issueId)
