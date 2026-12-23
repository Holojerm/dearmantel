import { describe, expect, it } from 'vitest'

import { textAsWords, wordsAsText } from '../shared/utils/story-sentences'
import type { StorySentence } from '../shared/utils/story-types'

const at = (seconds: number) => ({ part: 0, seconds })
const heard: StorySentence[] = [
  { text: 'We walked, um, two miles.', at: at(1), para: true },
  { text: 'Mr. Lee. drove us.', at: at(5) },
  { text: 'He sang.', at: at(9), para: true },
]

describe('typing the words', () => {
  it('goes there and back without a change', () => {
    expect(wordsAsText(heard)).toBe('We walked, um, two miles. Mr. Lee. drove us.\n\nHe sang.')
    expect(textAsWords(wordsAsText(heard), heard)).toEqual(heard)
  })

  it('keeps the place in the recording of a sentence that was put right', () => {
    const words = textAsWords('We walked, um, two miles. Mr Leaf drove us.\n\nHe sang.', heard)
    expect(words.map((one) => [one.text, one.at?.seconds])).toEqual([
      ['We walked, um, two miles.', 1],
      ['Mr Leaf drove us.', 5],
      ['He sang.', 9],
    ])
  })

  it('gives an added sentence no place it does not have', () => {
    const words = textAsWords(
      'We walked, um, two miles. Mr. Lee. drove us. Slowly. He sang.',
      heard,
    )
    expect(words[2]).toEqual({ text: 'Slowly.', at: null })
    expect(words[3]).toEqual({ text: 'He sang.', at: at(9) })
  })

  it('takes one away without moving the others', () => {
    const words = textAsWords('He sang.', heard)
    expect(words).toEqual([{ text: 'He sang.', at: at(9), para: true }])
  })

  it('cuts what was typed from nothing into sentences, and changes no word of it', () => {
    const text = 'it was "Red." And… fast! i think\nyes'
    expect(textAsWords(text, [])).toEqual([
      { text: 'it was "Red."', at: null, para: true },
      { text: 'And…', at: null },
      { text: 'fast!', at: null },
      { text: 'i think', at: null },
      { text: 'yes', at: null, para: true },
    ])
    expect(textAsWords('  \n ', [])).toEqual([])
  })
})
