// "Keep a copy": one folder with every recording as it was recorded, every page
// they wrote, the words, and a page that shows and plays them in any browser,
// with no internet and without us.

import type { StoryAnswerKind, StoryHow, StorySentence } from './story-types'

export interface StoryCopy {
  family: string
  name: string
  /** The first told first. */
  answers: {
    id: string
    question: string | null
    askedBy: string | null
    kind: StoryAnswerKind
    how: StoryHow
    by: string | null
    toldOn: string
    page: boolean
    parts: { id: string; type: string; seconds: number }[]
    /** Every version, the newest first. */
    words: {
      version: number
      source: 'machine' | 'person'
      checked: boolean
      sentences: StorySentence[]
    }[]
  }[]
}

type CopyAnswer = StoryCopy['answers'][number]

const plain = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .slice(0, 60)
    .trim()

export const copyFolder = (name: string) => `${plain(name) || 'Someone'} told us`

const ending = (type: string) => type.split('/')[1]?.replace(/[^a-z0-9]/g, '') || 'audio'

/** "2027-03-14 How far did you walk to school", numbered when a day has two. */
export function copyNames(answers: CopyAnswer[]): string[] {
  const used = new Map<string, number>()
  return answers.map((answer) => {
    const name = `${answer.toldOn} ${plain(answer.question ?? '') || 'Something else'}`
    const times = (used.get(name) ?? 0) + 1
    used.set(name, times)
    return times === 1 ? name : `${name} ${times}`
  })
}

export const copyPartFile = (name: string, answer: CopyAnswer, index: number) =>
  `${name}${answer.parts.length > 1 ? `, part ${index + 1}` : ''}.${ending(answer.parts[index]!.type)}`
export const copyPageFile = (name: string) => `${name}, the page.jpg`

const paragraphs = (sentences: StorySentence[]) =>
  sentences.reduce(
    (text, { text: line, para }, index) => text + (index === 0 ? '' : para ? '\n\n' : ' ') + line,
    '',
  )

const who = (copy: StoryCopy, answer: CopyAnswer) => {
  if (answer.how === 'alone') {
    return answer.kind === 'voice' ? `Told by ${copy.name}, alone` : `Written by ${copy.name}`
  }
  const by = answer.by ?? 'someone in the family'
  return answer.how === 'with' ? `Recorded by ${by}` : `Added by ${by}`
}

/** The words of one answer, with every version there has been. Empty when nobody wrote any. */
export function copyWords(copy: StoryCopy, answer: CopyAnswer): string {
  if (!answer.words.length) return ''
  const [latest, ...before] = answer.words
  const kind = (one: CopyAnswer['words'][number]) =>
    one.source === 'machine'
      ? 'what a machine heard'
      : one.checked
        ? 'checked against the recording'
        : 'not checked'
  return [
    answer.question ?? 'Something else',
    `${answer.toldOn}. ${who(copy, answer)}.`,
    '',
    `The words (${kind(latest!)}):`,
    '',
    paragraphs(latest!.sentences),
    ...before.flatMap((one) => [
      '',
      `Before that, version ${one.version} (${kind(one)}):`,
      '',
      paragraphs(one.sentences),
    ]),
    '',
  ].join('\n')
}

const ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}
const html = (text: string) => text.replace(/[&<>"']/g, (char) => ESCAPES[char]!)
const link = (file: string) => html(encodeURIComponent(file))

/** One page, needing nothing but a browser. `missing`: files that could not be fetched. */
export function copyPage(copy: StoryCopy, missing: ReadonlySet<string>): string {
  const names = copyNames(copy.answers)
  const answers = copy.answers.map((answer, at) => {
    const name = names[at]!
    const sounds = answer.parts
      .map((_, index) => copyPartFile(name, answer, index))
      .filter((file) => !missing.has(file))
      .map((file) => `<audio controls preload="none" src="${link(file)}"></audio>`)
    const page = copyPageFile(name)
    const picture =
      answer.page && !missing.has(page)
        ? `<img src="${link(page)}" alt="The page ${html(copy.name)} wrote">`
        : ''
    const words = answer.words[0]
      ? paragraphs(answer.words[0].sentences)
          .split('\n\n')
          .map((text) => `<p>${html(text)}</p>`)
          .join('\n')
      : ''
    const asked = answer.askedBy ? ` Asked by ${html(answer.askedBy)}.` : ''
    return `<article>
<h2>${html(answer.question ?? 'Something else')}</h2>
<p class="ours">${html(answer.toldOn)}. ${html(who(copy, answer))}.${asked}</p>
${[...sounds, picture, words].filter(Boolean).join('\n')}
</article>`
  })
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>What ${html(copy.name)} told us</title>
<style>
body { max-width: 40rem; margin: 3rem auto; padding: 0 1.25rem; font: 1.2rem/1.6 Georgia, serif; color: #2b2622; background: #fbf8f2 }
h1, h2 { font-weight: 400; line-height: 1.2 }
h1 { font-size: 2.4rem }
h2 { font-size: 1.7rem; margin: 3.5rem 0 0.25rem }
.ours { font: 1rem/1.5 system-ui, sans-serif; color: #5f564d; margin-top: 0 }
audio, img { display: block; width: 100%; height: auto; margin: 1rem 0 }
audio { height: 3.5rem }
</style>
<h1>What ${html(copy.name)} told us</h1>
<p class="ours">Kept by the ${html(copy.family.replace(/^the\s+/i, ''))} family. Every recording is in this folder, as it was recorded.</p>
${answers.join('\n')}
</html>
`
}
