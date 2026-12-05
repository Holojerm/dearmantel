// A person's mail days: any subset of Monday to Saturday, at least one,
// stored as a 6-bit mask (Monday is bit 0, Saturday bit 5). Sunday has no
// bit, so no setting can ever select it.

import { addDays, weekdayOf, type LocalDate } from './calendar'

export const ALL_MAIL_DAYS = 0b111111

/** `weekday` as `weekdayOf` returns it: 0 Sunday to 6 Saturday. */
function bitFor(weekday: number): number {
  return weekday === 0 ? 0 : 1 << (weekday - 1)
}

export function isValidMailDays(mask: number): boolean {
  return Number.isInteger(mask) && mask >= 1 && mask <= ALL_MAIL_DAYS
}

export function mailDaysFromWeekdays(weekdays: number[]): number {
  return weekdays.reduce((mask, weekday) => mask | bitFor(weekday), 0)
}

/** The weekdays (1 = Monday … 6 = Saturday) a mask delivers on. */
export function weekdaysFromMailDays(mask: number): number[] {
  return [1, 2, 3, 4, 5, 6].filter((weekday) => (mask & (1 << (weekday - 1))) !== 0)
}

export function isMailDay(mask: number, date: LocalDate): boolean {
  return (mask & bitFor(weekdayOf(date))) !== 0
}

/** The first mail day on or after `from`. */
export function nextMailDay(mask: number, from: LocalDate): LocalDate {
  if (!isValidMailDays(mask)) throw new Error(`Not a mail-day mask: ${mask}`)
  let date = from
  while (!isMailDay(mask, date)) date = addDays(date, 1)
  return date
}

/** The mail-day checkboxes. Their values are strings; the weekday number is parsed back out. */
export const MAIL_WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
].map((label, index) => ({ value: String(index + 1), label }))

/** The delivery hours on offer, 6 am to 9 pm. */
export const DELIVERY_HOURS = Array.from({ length: 16 }, (_, index) => index + 6).map((hour) => ({
  value: hour,
  label: `${hour % 12 || 12} ${hour < 12 ? 'am' : 'pm'}`,
}))

/** "Monday to Saturday, at 10 am", or the days by name: when post comes. */
export function mailRhythm(weekdays: number[], hour: number): string {
  const days =
    weekdays.length === MAIL_WEEKDAYS.length
      ? 'Monday to Saturday'
      : MAIL_WEEKDAYS.filter((day) => weekdays.includes(Number(day.value)))
          .map((day) => day.label)
          .join(', ')
  const at = DELIVERY_HOURS.find((option) => option.value === hour)?.label
  return at ? `${days}, at ${at}` : days
}
