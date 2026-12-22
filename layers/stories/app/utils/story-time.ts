// Days and lengths of time, as the pages of stories say them.

/** The day it is where they are, 'YYYY-MM-DD'. */
export const today = () => new Date().toLocaleDateString('en-CA')

/** "less than a minute", "a minute", "12 minutes" */
export function aboutLong(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (seconds < 45) return 'less than a minute'
  return minutes <= 1 ? 'a minute' : `${minutes} minutes`
}

/** "4:07" */
export function clockTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/** "2027-03" as "March 2027" */
export const monthName = (issue: string) =>
  new Date(`${issue}-15T12:00:00Z`).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
