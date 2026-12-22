// How the family's pages say what is known about an answer.

import type { StoryHad, StorySubject } from '../../shared/utils/questions'
import type { StoryAnswerView } from '../../shared/utils/story-types'

export const SUBJECT_LABELS: Record<StorySubject, string> = {
  loss: 'People they have lost',
  death: 'Dying, and what comes after',
  estrangement: 'Falling out with someone',
  secrets: 'Things the family does not talk about',
  romance: 'Love, and who came before',
  body: 'Growing up, growing old and the body',
  money: 'Money',
  moving: 'Leaving a home or a country',
  war: 'War',
  birth: 'Having children, or not',
  faith: 'Faith',
}

export const HAD_LABELS: Record<StoryHad, string> = {
  parents: 'Their parents',
  partner: 'A husband, wife or partner',
  children: 'Their own children',
  siblings: 'Brothers and sisters',
}

/** "Told to Ann", "Written by Rose", for the line above an answer. */
export function howTold(answer: Pick<StoryAnswerView, 'kind' | 'how' | 'by'>, name: string) {
  const by = answer.by ?? 'someone in the family'
  if (answer.kind === 'page') return `A page ${name} wrote, added by ${by}`
  if (answer.how === 'alone') {
    return answer.kind === 'voice' ? `${name} recorded this` : `${name} wrote this here`
  }
  return answer.how === 'with' ? `Told to ${by}` : `Typed for ${name} by ${by}`
}
