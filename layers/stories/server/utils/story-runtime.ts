// What the stories' rules need from the running app: storage, the printing of
// pages, and the machine that writes down recordings, when it is switched on.

import { blob } from '@nuxthub/blob'
import type { H3Event } from 'nitro/h3'

import { toBase64 } from '#layers/print/server/utils/pdf-renderer'
import { printStore, renderPrintPdf } from '#layers/print/server/utils/print-runtime'

import { sampleBookPrinter } from './book-printer'
import type { StoryStore } from './story-answers'
import { bucketFiles, openStoryFile, removeFilesUnder, type StoryBucket } from './story-files'
import { whisper, type Transcriber } from './story-transcriber'

export const storyStore: StoryStore = {
  ...printStore,
  removeUnder: (prefix) => removeFilesUnder(blob, prefix),
}

/** The bucket itself, where there is one: only it can read a part of a file. */
function bucket(): StoryBucket | null {
  const { __env__: env } = globalThis as { __env__?: { BLOB?: StoryBucket } }
  return env?.BLOB ?? null
}
const onDisk: Parameters<typeof openStoryFile>[0] = {
  size: async (key) => (await blob.get(key))?.size ?? null,
  async read(key, range) {
    const found = await blob.get(key)
    const part = range ? found?.slice(range.offset, range.offset + range.length) : found
    return part ? new Uint8Array(await part.arrayBuffer()) : null
  },
}

/** Null when it is off, which it is until the privacy page says that it is on. */
export function storyTranscriber(event: H3Event): Transcriber | null {
  const { stories, print } = useRuntimeConfig(event)
  if (!stories.transcribe || !print.renderAccount || !stories.transcribeToken) return null
  return whisper({ account: print.renderAccount, token: stories.transcribeToken }, toBase64)
}

/**
 * A file somebody may hear or see, answering a request for a part of it:
 * Safari will not play a recording from a server that cannot. Never kept by
 * anything between here and them, nor by the browser: what is taken away is gone.
 */
export async function serveStoryFile(event: H3Event, key: string, type: string) {
  const r2 = bucket()
  const file = await openStoryFile(
    r2 ? bucketFiles(r2) : onDisk,
    key,
    getHeader(event, 'range') ?? '',
  )
  if (!file) throw createError({ statusCode: 404, message: 'That is not here any more.' })
  setHeader(event, 'Content-Type', type)
  setHeader(event, 'Cache-Control', 'private, no-store')
  setHeader(event, 'Accept-Ranges', 'bytes')
  setHeader(event, 'X-Content-Type-Options', 'nosniff')
  for (const [name, value] of Object.entries(file.headers)) setHeader(event, name, value)
  setResponseStatus(event, file.status)
  return file.body
}

/** The only printer there is yet prints nothing (book-printer.ts). */
export const bookPrinter = sampleBookPrinter

export const renderBookPdf = (html: string): Promise<Uint8Array> => renderPrintPdf(html)
