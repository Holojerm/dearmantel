// Puts "Keep a copy" together on this device: fetches every recording and page
// through the family's own routes, and stores them as they are.

import { zipBlob, type ZipFile } from '#layers/post/app/utils/zip'

import {
  copyFolder,
  copyNames,
  copyPage,
  copyPageFile,
  copyPartFile,
  copyWords,
  type StoryCopy,
} from '../../shared/utils/story-copy'

const text = (value: string) => new TextEncoder().encode(value) as Uint8Array<ArrayBuffer>

export async function buildStoryCopy(
  copy: StoryCopy,
  answers: string,
  now: Date,
  onProgress: (at: number, of: number) => void,
): Promise<{ blob: Blob; name: string; missing: number }> {
  const folder = copyFolder(copy.name)
  const names = copyNames(copy.answers)
  const wanted = copy.answers.flatMap((answer, at) => [
    ...answer.parts.map((part, index) => ({
      file: copyPartFile(names[at]!, answer, index),
      url: `${answers}/${answer.id}/parts/${part.id}`,
    })),
    ...(answer.page
      ? [{ file: copyPageFile(names[at]!), url: `${answers}/${answer.id}/page` }]
      : []),
  ])
  const files: ZipFile[] = []
  const missing = new Set<string>()
  for (const [index, { file, url }] of wanted.entries()) {
    onProgress(index + 1, wanted.length)
    const response = await fetch(url)
    if (response.status === 404) missing.add(file)
    else if (!response.ok) throw new Error(`Something could not be fetched (${response.status}).`)
    else {
      files.push({
        name: `${folder}/${file}`,
        data: new Uint8Array(await response.arrayBuffer()),
      })
    }
  }
  for (const [at, answer] of copy.answers.entries()) {
    const words = copyWords(copy, answer)
    if (words) files.push({ name: `${folder}/${names[at]}.txt`, data: text(words) })
  }
  files.unshift({ name: `${folder}/Open this first.html`, data: text(copyPage(copy, missing)) })
  return {
    blob: zipBlob(files, now),
    name: `${folder}, ${now.toLocaleDateString('en-CA')}.zip`,
    missing: missing.size,
  }
}
