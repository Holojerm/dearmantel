// Days as people read them. A calendar day ('YYYY-MM-DD') is already where
// its person is, so it is drawn at noon UTC and never moves; a timestamp is
// shown on the device's own calendar.

/** A calendar day as "Friday 20 November". */
export function longDay(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
}

/**
 * A calendar day with its year: "June 14, 2044". An opening day can be years
 * away, so unlike an arrival it is never shown without one.
 */
export function yearDay(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

/** The day of a timestamp: "20 November". */
export function stampDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })
}

/** The day of a timestamp with its year: "20 November 2026". */
export function stampYearDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}
