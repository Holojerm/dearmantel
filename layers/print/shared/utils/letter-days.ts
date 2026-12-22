// The days a gift note takes in the post, counted from the printer's own published
// times and never from a guess: two working days to print it, then First
// Class. A letter is planned by the latest day it is likely to arrive, so the
// day a giver needs it by is met by the slow post, not the quick one. These
// are likely days: nothing here is a promise, and nobody is told it arrived.
//
// Every function takes `now` or a day. A day is the printer's own, in
// California, where the working day is cut off.

import {
  addDays,
  localParts,
  toLocalDate,
  weekdayOf,
  type LocalDate,
} from '#layers/post/shared/utils/calendar'

export const LETTER_ZONE = 'America/Los_Angeles'

/**
 * The printer closes a day's run at 10:00 and waits four hours in case the
 * letter is stopped. A letter handed over by 05:00 is in that day's run with an
 * hour to spare; later in the day it is the next working day's.
 */
export const LETTER_RUN_HOUR = 5
/** When a day's letters start being handed over. */
export const LETTER_HAND_OFF_HOUR = 1

const PRINTING_DAYS = 2
const POST_DAYS_FEW = 2
/** The printer says five to seven. The post office says one to five. */
const POST_DAYS_LIKELY = 5
const POST_DAYS_MANY = 7

/** How far ahead a day may be asked for. Longer, and an address is likelier to have changed. */
export const LETTER_AHEAD_DAYS = 60

const nthWeekday = (year: number, month: number, weekday: number, nth: number): LocalDate => {
  const first = toLocalDate(year, month, 1)
  return addDays(first, ((weekday - weekdayOf(first) + 7) % 7) + (nth - 1) * 7)
}

const lastMonday = (year: number, month: number): LocalDate => {
  const last = addDays(toLocalDate(year, month + 1, 1), -1)
  return addDays(last, -((weekdayOf(last) + 6) % 7))
}

/**
 * Days the printer or the post office is closed: the federal holidays, with
 * the weekday each is kept on when it falls on a weekend, and the days the
 * printer adds of its own.
 */
function closedDays(year: number): Set<LocalDate> {
  const fixed = [
    toLocalDate(year, 1, 1),
    toLocalDate(year, 6, 19),
    toLocalDate(year, 7, 4),
    toLocalDate(year, 11, 11),
    toLocalDate(year, 12, 25),
    // Next year's first day, when it is kept on this year's last.
    toLocalDate(year + 1, 1, 1),
  ]
  const kept = fixed.map((day) => {
    const weekday = weekdayOf(day)
    return weekday === 6 ? addDays(day, -1) : weekday === 0 ? addDays(day, 1) : day
  })
  const thanksgiving = nthWeekday(year, 11, 4, 4)
  return new Set([
    ...fixed,
    ...kept,
    nthWeekday(year, 1, 1, 3),
    nthWeekday(year, 2, 1, 3),
    lastMonday(year, 5),
    nthWeekday(year, 9, 1, 1),
    nthWeekday(year, 10, 1, 2),
    thanksgiving,
    addDays(thanksgiving, 1),
    toLocalDate(year, 12, 24),
    toLocalDate(year, 12, 31),
  ])
}

const closedIn = new Map<number, Set<LocalDate>>()

const isClosed = (day: LocalDate): boolean => {
  const year = Number(day.slice(0, 4))
  let closed = closedIn.get(year)
  if (!closed) closedIn.set(year, (closed = closedDays(year)))
  return closed.has(day)
}

/** Monday to Friday, when the printer and the post office are both open. */
export function isLetterDay(day: LocalDate): boolean {
  const weekday = weekdayOf(day)
  return weekday !== 0 && weekday !== 6 && !isClosed(day)
}

/** Post is delivered on Saturdays too, but not on a holiday. */
const isDeliveryDay = (day: LocalDate) => weekdayOf(day) !== 0 && !isClosed(day)

function count(from: LocalDate, days: number, counts: (day: LocalDate) => boolean): LocalDate {
  let day = from
  for (let left = days; left > 0;) {
    day = addDays(day, 1)
    if (counts(day)) left -= 1
  }
  return day
}

const onOrAfter = (day: LocalDate): LocalDate => {
  let next = day
  while (!isLetterDay(next)) next = addDays(next, 1)
  return next
}

/** The next day a letter could be handed over and be in that day's run. */
export function nextHandOff(now: Date): LocalDate {
  const { date, hour } = localParts(now, LETTER_ZONE)
  return onOrAfter(hour < LETTER_RUN_HOUR ? date : addDays(date, 1))
}

/** The days a letter handed over on `handOff` is likely to arrive between. */
export function arrivalWindow(handOff: LocalDate): { from: LocalDate; to: LocalDate } {
  const inThePost = count(handOff, PRINTING_DAYS, isLetterDay)
  return {
    from: count(inThePost, POST_DAYS_FEW, isDeliveryDay),
    to: count(inThePost, POST_DAYS_MANY, isLetterDay),
  }
}

const usually = (handOff: LocalDate): LocalDate =>
  count(count(handOff, PRINTING_DAYS, isLetterDay), POST_DAYS_LIKELY, isLetterDay)

/** The first day it should be in the post by, for one handed over on `handOff`. */
export const inThePostBy = (handOff: LocalDate): LocalDate =>
  count(handOff, PRINTING_DAYS, isLetterDay)

export interface LetterPlan {
  /** The day it is handed to the printer. */
  handOff: LocalDate
  from: LocalDate
  to: LocalDate
  /**
   * How sure the day asked for is. `safe`: the slow post makes it. `likely`:
   * the usual post does. `late`: it will probably come after that day.
   */
  chance: 'safe' | 'likely' | 'late'
}

/**
 * When to hand a letter over for the day it is needed by: the last day whose
 * slowest post still makes it, or the next one there is. With no day, the
 * next one there is.
 */
export function planLetter(arriveBy: LocalDate | null, now: Date): LetterPlan {
  let handOff = nextHandOff(now)
  let window = arrivalWindow(handOff)
  if (!arriveBy) return { handOff, ...window, chance: 'safe' }
  if (window.to > arriveBy) {
    return { handOff, ...window, chance: usually(handOff) > arriveBy ? 'late' : 'likely' }
  }
  for (;;) {
    const later = onOrAfter(addDays(handOff, 1))
    const next = arrivalWindow(later)
    if (next.to > arriveBy) return { handOff, ...window, chance: 'safe' }
    handOff = later
    window = next
  }
}

/** The first and last day a giver may ask for, or null for one outside them. */
export function letterDayBounds(now: Date): { first: LocalDate; last: LocalDate } {
  const { date } = localParts(now, LETTER_ZONE)
  return { first: addDays(date, 1), last: addDays(date, LETTER_AHEAD_DAYS) }
}

/** The second Sunday of May, this year's or, once it is past, the next. */
export function nextMothersDay(now: Date): LocalDate {
  const { date } = localParts(now, LETTER_ZONE)
  const year = Number(date.slice(0, 4))
  const thisYear = nthWeekday(year, 5, 0, 2)
  return thisYear >= date ? thisYear : nthWeekday(year + 1, 5, 0, 2)
}

/** The last day to pay for a letter that is needed by `arriveBy`, through the end of that day. */
export function lastSafeDay(arriveBy: LocalDate): LocalDate {
  let handOff = addDays(arriveBy, -1)
  while (!isLetterDay(handOff) || arrivalWindow(handOff).to > arriveBy) {
    handOff = addDays(handOff, -1)
  }
  return addDays(handOff, -1)
}

/** True once a letter due on `handOff` may be given to the printer. */
export function handOffDue(handOff: LocalDate, now: Date): boolean {
  const { date, hour } = localParts(now, LETTER_ZONE)
  if (!isLetterDay(date)) return false
  return handOff < date || (handOff === date && hour >= LETTER_HAND_OFF_HOUR)
}
