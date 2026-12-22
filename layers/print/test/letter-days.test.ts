// The days a gift note takes: closed days, the printer's cut-off, the window
// it is likely to arrive in, and the last safe day to pay for a given day.

import { describe, expect, it } from 'vitest'

import {
  arrivalWindow,
  handOffDue,
  isLetterDay,
  lastSafeDay,
  letterDayBounds,
  nextHandOff,
  nextMothersDay,
  planLetter,
} from '../shared/utils/letter-days'

/** 09:00 in California on a day in summer time. */
const nine = (day: string) => new Date(`${day}T16:00:00Z`)

describe('days the printer works', () => {
  it('is closed on every day it published for 2026, and on postal holidays', () => {
    const closed = ['01-01', '01-19', '02-16', '05-25', '06-19', '07-03', '09-07', '10-12']
    closed.push('11-11', '11-26', '11-27', '12-24', '12-25', '12-31')
    for (const day of closed) expect(isLetterDay(`2026-${day}`), day).toBe(false)
  })

  it('is closed at weekends and open on an ordinary weekday', () => {
    expect(isLetterDay('2027-04-24')).toBe(false)
    expect(isLetterDay('2027-04-25')).toBe(false)
    expect(isLetterDay('2027-04-26')).toBe(true)
  })

  it('keeps a holiday that falls on a weekend on the weekday beside it', () => {
    // 4 July 2027 is a Sunday; 1 January 2028 is a Saturday.
    expect(isLetterDay('2027-07-05')).toBe(false)
    expect(isLetterDay('2027-12-31')).toBe(false)
    expect(isLetterDay('2028-01-03')).toBe(true)
  })
})

describe('handing a letter over', () => {
  it('makes the same day before five in California, and the next working day after', () => {
    expect(nextHandOff(new Date('2027-04-26T11:59:00Z'))).toBe('2027-04-26')
    expect(nextHandOff(new Date('2027-04-26T12:00:00Z'))).toBe('2027-04-27')
    expect(nextHandOff(nine('2027-04-23'))).toBe('2027-04-26')
  })

  it('reads the clock in California, in winter time too', () => {
    // 04:30 in California in January is 12:30 UTC; the same instant in April is 05:30.
    expect(nextHandOff(new Date('2027-01-12T12:30:00Z'))).toBe('2027-01-12')
    expect(nextHandOff(new Date('2027-04-13T12:30:00Z'))).toBe('2027-04-14')
  })

  it('is due from one in the morning, never early, never on a closed day', () => {
    expect(handOffDue('2027-04-26', new Date('2027-04-26T07:59:00Z'))).toBe(false)
    expect(handOffDue('2027-04-26', new Date('2027-04-26T08:00:00Z'))).toBe(true)
    expect(handOffDue('2027-04-26', nine('2027-04-27'))).toBe(true)
    expect(handOffDue('2027-04-23', nine('2027-04-24'))).toBe(false)
  })
})

describe('when it should arrive', () => {
  it('counts printing on working days, the quick post on Saturdays, the slow post not', () => {
    // Monday 26 April: printed by Wednesday 28.
    expect(arrivalWindow('2027-04-26')).toEqual({ from: '2027-04-30', to: '2027-05-07' })
    // Thursday 22 April: printed by Monday 26.
    expect(arrivalWindow('2027-04-22')).toEqual({ from: '2027-04-28', to: '2027-05-05' })
  })

  it('goes round a holiday', () => {
    // Memorial Day 2027 is Monday 31 May.
    expect(arrivalWindow('2027-05-26')).toEqual({ from: '2027-06-01', to: '2027-06-09' })
  })

  it('holds a letter until the last day that is still safe', () => {
    const plan = planLetter('2027-05-08', nine('2027-04-05'))
    expect(plan).toEqual({
      handOff: '2027-04-26',
      from: '2027-04-30',
      to: '2027-05-07',
      chance: 'safe',
    })
  })

  it('says when only the usual post would make it, and when it will probably be late', () => {
    // Paid on 26 or 27 April: with the printer by the 28th, in the post by the 30th.
    expect(planLetter('2027-05-08', nine('2027-04-26')).chance).toBe('likely')
    expect(planLetter('2027-05-08', nine('2027-04-27')).chance).toBe('likely')
    expect(planLetter('2027-05-08', nine('2027-04-28')).chance).toBe('late')
  })

  it('goes on the next working day when no day is asked for', () => {
    expect(planLetter(null, nine('2027-04-23')).handOff).toBe('2027-04-26')
  })
})

describe("Mother's Day", () => {
  it('is the second Sunday of May, and next year once it is past', () => {
    expect(nextMothersDay(nine('2027-04-05'))).toBe('2027-05-09')
    expect(nextMothersDay(nine('2027-05-09'))).toBe('2027-05-09')
    expect(nextMothersDay(nine('2027-05-10'))).toBe('2028-05-14')
  })

  it('is safe to pay for through Sunday 25 April 2027', () => {
    expect(lastSafeDay('2027-05-08')).toBe('2027-04-25')
    expect(planLetter('2027-05-08', new Date('2027-04-26T06:59:00Z')).chance).toBe('safe')
  })
})

it('takes a day from tomorrow to sixty days ahead', () => {
  expect(letterDayBounds(nine('2027-04-05'))).toEqual({ first: '2027-04-06', last: '2027-06-04' })
})
