// The set of questions, and which of them a family is offered: never one about
// a subject nobody has said may be asked about.

import { describe, expect, it } from 'vitest'

import {
  CAREFUL,
  FIRST_TWELVE,
  fillQuestions,
  LIBRARY,
  libraryQuestion,
  mayAsk,
  STORY_HAD,
  STORY_SUBJECTS,
} from '../shared/utils/questions'
import { STORY_QUESTION_MAX } from '../shared/utils/story-types'

describe('the set', () => {
  it('has well over a hundred questions, each its own', () => {
    expect(LIBRARY.length).toBeGreaterThanOrEqual(100)
    expect(new Set(LIBRARY.map((one) => one.id)).size).toBe(LIBRARY.length)
    expect(new Set(LIBRARY.map((one) => one.ask.toLowerCase())).size).toBe(LIBRARY.length)
  })

  it('fits the page, and asks once', () => {
    for (const { id, ask, help } of LIBRARY) {
      expect(ask.length, id).toBeLessThanOrEqual(STORY_QUESTION_MAX)
      expect((help ?? '').length, id).toBeLessThanOrEqual(STORY_QUESTION_MAX)
      expect(`${ask}${help ?? ''}`, id).not.toMatch(/[—–]|\s{2}|^\s|\s$/)
    }
  })

  it('names no word for a condition, and nothing about letters', () => {
    for (const { id, ask, help } of LIBRARY) {
      expect(`${ask} ${help ?? ''}`, id).not.toMatch(/dementia|alzheimer|legacy|memoir/i)
    }
  })

  it('has enough that need no memory for two years', () => {
    expect(LIBRARY.filter((one) => one.gentle && !one.touches?.length).length).toBeGreaterThan(24)
  })
})

describe('the first twelve', () => {
  it('are all there, touch nothing, take nothing for granted, and differ', () => {
    const first = FIRST_TWELVE.map((id) => libraryQuestion(id)!)
    for (const one of first) {
      expect(one.touches ?? []).toEqual([])
      expect(one.assumes ?? []).toEqual([])
    }
    expect(new Set(first.map((one) => one.theme)).size).toBe(12)
  })
})

describe('what is asked', () => {
  it('leaves every sensitive subject alone until it is allowed', () => {
    for (const one of LIBRARY.filter((question) => question.touches?.length)) {
      expect(mayAsk(one, CAREFUL), one.id).toBe(false)
      expect(mayAsk(one, { ...CAREFUL, open: [...STORY_SUBJECTS] }), one.id).toBe(true)
    }
  })

  it('needs every subject a question touches to be allowed, not one of them', () => {
    const both = LIBRARY.find((one) => (one.touches?.length ?? 0) > 1)!
    expect(mayAsk(both, { ...CAREFUL, open: [both.touches![0]!] })).toBe(false)
  })

  it('never asks after what somebody did not have', () => {
    for (const had of STORY_HAD) {
      const care = { open: [...STORY_SUBJECTS], without: [had], gentleOnly: false }
      const asked = LIBRARY.filter((one) => mayAsk(one, care))
      expect(asked.some((one) => one.assumes?.includes(had))).toBe(false)
    }
  })

  it('puts none that touches a subject in the queue by itself, allowed or not', () => {
    const care = { ...CAREFUL, open: [...STORY_SUBJECTS] }
    for (const one of fillQuestions(care, [], 200)) expect(one.touches ?? []).toEqual([])
  })

  it('asks only the gentle ones when remembering is hard', () => {
    const filled = fillQuestions({ ...CAREFUL, gentleOnly: true }, [], 24)
    expect(filled).toHaveLength(24)
    expect(filled.every((one) => one.gentle)).toBe(true)
  })

  it('starts with the first twelve, then takes one theme after another, and repeats none', () => {
    const filled = fillQuestions(CAREFUL, [], 36).map((one) => one.id)
    expect(filled.slice(0, 12)).toEqual([...FIRST_TWELVE])
    expect(new Set(filled).size).toBe(36)
    const themes = fillQuestions(CAREFUL, [], 24)
      .slice(12)
      .map((one) => one.theme)
    for (let at = 1; at < themes.length; at++) expect(themes[at]).not.toBe(themes[at - 1])
    expect(fillQuestions(CAREFUL, filled, 5).some((one) => filled.includes(one.id))).toBe(false)
  })
})
