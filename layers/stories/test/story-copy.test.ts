// What "Keep a copy" puts in the folder.

import { describe, expect, it } from 'vitest'

import {
  copyFolder,
  copyNames,
  copyPage,
  copyPartFile,
  copyWords,
  type StoryCopy,
} from '../shared/utils/story-copy'

const line = (text: string, para?: true) => ({ text, at: null, ...(para ? { para } : {}) })
const copy: StoryCopy = {
  family: 'The Lees',
  name: 'Rose',
  answers: [
    {
      id: 'a',
      question: 'Who <b>taught</b> you to cook?',
      askedBy: 'Leo',
      kind: 'voice',
      how: 'with',
      by: 'Ann',
      toldOn: '2027-03-14',
      page: false,
      parts: [
        { id: 'p1', type: 'audio/webm', seconds: 60 },
        { id: 'p2', type: 'audio/mp4', seconds: 30 },
      ],
      words: [
        {
          version: 2,
          source: 'person',
          checked: true,
          sentences: [line('My aunt.'), line('Um, no.', true)],
        },
        { version: 1, source: 'machine', checked: false, sentences: [line('My ant.')] },
      ],
    },
    {
      id: 'b',
      question: null,
      askedBy: null,
      kind: 'page',
      how: 'added',
      by: null,
      toldOn: '2027-03-14',
      page: true,
      parts: [],
      words: [],
    },
  ],
}

describe('the copy', () => {
  it('names files by the day and the question, safely, and never the same twice', () => {
    const names = copyNames([...copy.answers, copy.answers[0]!])
    expect(names).toEqual([
      '2027-03-14 Who b taught b you to cook',
      '2027-03-14 Something else',
      '2027-03-14 Who b taught b you to cook 2',
    ])
    expect(copyPartFile(names[0]!, copy.answers[0]!, 1)).toBe(`${names[0]}, part 2.mp4`)
    expect(copyFolder('../Rose/')).toBe('Rose told us')
  })

  it('has every version of the words, and says what each is', () => {
    const words = copyWords(copy, copy.answers[0]!)
    expect(words).toContain('The words (checked against the recording):\n\nMy aunt.\n\nUm, no.')
    expect(words).toContain('Before that, version 1 (what a machine heard):\n\nMy ant.')
    expect(copyWords(copy, copy.answers[1]!)).toBe('')
  })

  it('makes a page that carries no markup of theirs, and leaves out what is missing', () => {
    const [name] = copyNames(copy.answers)
    const page = copyPage(copy, new Set([copyPartFile(name!, copy.answers[0]!, 0)]))
    expect(page).not.toContain('<b>')
    expect(page).toContain('Who &lt;b&gt;taught')
    expect(page.match(/<audio/g)).toHaveLength(1)
    expect(page).toContain('Added by someone in the family.')
    expect(page).toContain('Kept by the Lees family.')
  })
})
