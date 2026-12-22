import { describe, expect, it } from 'vitest'

import { giftable, giftStep, giftStepsBefore } from '../shared/utils/gift-steps'
import type { GiftNoteView, GiftPerson, GiftView } from '../shared/utils/gift-types'

const person = (more: Partial<GiftPerson> = {}): GiftPerson => ({
  id: 'nana',
  name: 'Nana',
  postOnly: true,
  addressState: 'IL',
  typed: null,
  gazette: 'none',
  ...more,
})
const note = (more: Partial<GiftNoteView> = {}) =>
  ({
    status: 'draft',
    words: { greeting: 'Dear Nana', words: 'Hello.', signed: 'Ann', photoId: null },
    ...more,
  }) as GiftNoteView
const view = (more: Partial<GiftView> = {}) =>
  ({
    people: [person()],
    notes: {},
    myAddress: { id: 'a' },
    ...more,
  }) as GiftView

describe('the step someone giving the gazette is on', () => {
  it('goes in order, from what is saved', () => {
    expect(giftStep(view(), null)).toBe('who')
    expect(giftStep(view({ people: [person({ addressState: null })] }), 'nana')).toBe('where')
    expect(giftStep(view({ myAddress: null }), 'nana')).toBe('from')
    expect(giftStep(view(), 'nana')).toBe('words')
    expect(giftStep(view({ notes: { nana: note() } }), 'nana')).toBe('pages')
    expect(giftStep(view({ notes: { nana: note({ status: 'approved' }) } }), 'nana')).toBe('pay')
  })

  it('ends when it is paid for, and never offers paying twice', () => {
    const people = [person({ gazette: 'mine' })]
    const at = (status: GiftNoteView['status']) =>
      giftStep(view({ people, notes: { nana: note({ status }) } }), 'nana')
    expect(at('approved')).toBe('placed')
    for (const status of ['sending', 'printing', 'posted', 'returned'] as const) {
      expect(at(status)).toBe('placed')
    }
    // Paid, and the note was stopped, refused or its words changed: read it again.
    for (const status of ['draft', 'stopped', 'failed'] as const) expect(at(status)).toBe('pages')
  })

  it('goes back to an address that has been removed since', () => {
    const notes = { nana: note({ status: 'approved' }) }
    const people = [person({ addressState: null, gazette: 'mine' })]
    expect(giftStep(view({ people, notes }), 'nana')).toBe('where')
  })

  it('leaves out someone whose gazette another person pays for', () => {
    const theirs = view({ people: [person({ gazette: 'theirs' })] })
    expect(giftable(theirs)).toEqual([])
    expect(giftStep(theirs, 'nana')).toBe('who')
  })

  it('lets every answered step be opened again, until it is placed', () => {
    expect(giftStepsBefore('words')).toEqual(['who', 'where', 'from'])
    expect(giftStepsBefore('placed')).toEqual([])
  })
})
