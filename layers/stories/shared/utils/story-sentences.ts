// The written words of an answer as somebody types them, and as they are kept:
// sentence by sentence, so that each can be played from where it was said. A
// new line starts a new paragraph. No word is touched on the way.

import type { StorySentence } from './story-types'

/** The words as one piece of text to type in. */
export const wordsAsText = (sentences: StorySentence[]) =>
  sentences.reduce(
    (text, { text: line, para }, at) => text + (at === 0 ? '' : para ? '\n\n' : ' ') + line,
    '',
  )

/** After a full stop, a question mark or dots, and any quotation mark that closes there. */
const SENTENCE_END = /[.!?…]+["'”’)]*(?=\s)/g

function cut(text: string): string[] {
  const found: string[] = []
  let from = 0
  for (const match of text.matchAll(SENTENCE_END)) {
    const until = match.index + match[0].length
    found.push(text.slice(from, until).trim())
    from = until
  }
  found.push(text.slice(from).trim())
  return found.filter(Boolean)
}

/**
 * The text as sentences again. One that was not touched is the one it was, with
 * its place in the recording; one that was changed takes the place of the one
 * it stands for, when that is plain.
 */
export function textAsWords(text: string, before: StorySentence[]): StorySentence[] {
  const made: (StorySentence & { was: number | null })[] = []
  let next = 0
  for (const block of text.split(/\n+/)) {
    let rest = block.replace(/\s+/g, ' ').trim()
    let para = true
    const put = (line: string, was: number | null) => {
      const old = was === null ? null : before[was]!
      made.push({ text: line, at: old?.at ?? null, ...(para ? { para: true as const } : {}), was })
      para = false
    }
    while (rest) {
      // An untouched one, though it may hold a full stop of its own.
      const same = before.findIndex(
        (one, at) => at >= next && (rest === one.text || rest.startsWith(`${one.text} `)),
      )
      if (same >= 0) {
        put(before[same]!.text, same)
        rest = rest.slice(before[same]!.text.length).trim()
        next = same + 1
        continue
      }
      const line = cut(rest)[0]!
      put(line, null)
      rest = rest.slice(line.length).trim()
    }
  }
  // Between two that were not touched, the changed ones stand for each other in turn.
  let last = -1
  for (const [at, one] of made.entries()) {
    if (one.was !== null) {
      last = one.was
      continue
    }
    const following = made.slice(at).find((later) => later.was !== null)?.was ?? before.length
    if (last + 1 < following) {
      last += 1
      one.at = before[last]!.at
    }
  }
  return made.map(({ text: line, at, para }) => ({ text: line, at, ...(para ? { para } : {}) }))
}
