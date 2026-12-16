// What one copy prints under each photo, where the person posting it changed
// the caption, the day or the name for that copy alone.

import { describe, expect, it } from 'vitest'

import { gazetteByline, gazetteCaption } from '../shared/utils/gazette-copy'
import { proofRequestSchema } from '../shared/utils/print-types'

const photo = {
  caption: 'At the lake.',
  uploaderName: 'Ann',
  takenOn: '2026-10-28',
  createdAt: '2026-11-02T10:00:00.000Z',
}

describe('the lines under a photo in one copy', () => {
  it('is the album as it is, when nothing was changed', () => {
    expect(gazetteCaption(photo)).toBe('At the lake.')
    expect(gazetteByline(photo)).toBe('Ann, 28 October')
    expect(gazetteByline({ ...photo, takenOn: null })).toBe('Ann, 2 November')
  })

  it('prints the caption written for this copy, or none when it was emptied', () => {
    expect(gazetteCaption(photo, { caption: 'Gran, this is the lake we told you about.' })).toBe(
      'Gran, this is the lake we told you about.',
    )
    expect(gazetteCaption(photo, { caption: '  ' })).toBeNull()
    expect(gazetteCaption({ caption: null }, { caption: 'Our first snow.' })).toBe(
      'Our first snow.',
    )
  })

  it('prints the day chosen for this copy, or the day it was added', () => {
    expect(gazetteByline(photo, { takenOn: '2019-07-14' })).toBe('Ann, 14 July 2019')
    expect(gazetteByline(photo, { takenOn: null })).toBe('Ann, 2 November')
  })

  it('leaves out who added it when asked', () => {
    expect(gazetteByline(photo, { showName: false })).toBe('28 October')
    expect(gazetteByline({ ...photo, uploaderName: null })).toBe('28 October')
  })
})

describe('asking for a proof', () => {
  const id = 'cccccccc-0000-4000-8000-000000000001'
  const base = { photoIds: [id], leadId: null, recipientId: 'rose' }

  it('needs no changes or words', () => {
    expect(proofRequestSchema.parse(base)).toEqual({
      ...base,
      maxPages: 4,
      edits: {},
      greeting: '',
      afterword: '',
    })
  })

  it('keeps the words trimmed, and turns away too many or a day that is not real', () => {
    const asked = proofRequestSchema.parse({
      ...base,
      greeting: '  Dear Mom and Dad,  ',
      edits: { [id]: { caption: ' The lake. ', takenOn: '2026-10-28', showName: false } },
    })
    expect(asked.greeting).toBe('Dear Mom and Dad,')
    expect(asked.edits[id]).toEqual({
      caption: 'The lake.',
      takenOn: '2026-10-28',
      showName: false,
    })
    expect(proofRequestSchema.safeParse({ ...base, greeting: 'x'.repeat(241) }).success).toBe(false)
    expect(proofRequestSchema.safeParse({ ...base, afterword: 'x'.repeat(601) }).success).toBe(
      false,
    )
    expect(
      proofRequestSchema.safeParse({ ...base, edits: { [id]: { takenOn: '2026-02-30' } } }).success,
    ).toBe(false)
    expect(proofRequestSchema.safeParse({ ...base, edits: { nope: {} } }).success).toBe(false)
  })
})
