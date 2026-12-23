// A family's files in storage: hearing one, and removing all there is under a
// name. A browser asks for a recording in many small parts, so each is read as
// that part alone and passed on as it comes, never the whole file for each.

import { parseByteRange } from '#server/utils/video-ranges'

/** The bucket, as much of it as this needs. Local development keeps files on disk and has none. */
export interface StoryBucket {
  head(key: string): Promise<{ size: number } | null>
  get(
    key: string,
    options?: { range: { offset: number; length: number } },
  ): Promise<{ body: ReadableStream } | null>
}

export interface StoryFile {
  status: 200 | 206 | 416
  headers: Record<string, string>
  body: ReadableStream | Uint8Array | null
}

/** What answers a request for a file, or for a part of it. Null when it is not there. */
export async function openStoryFile(
  source: {
    size(key: string): Promise<number | null>
    read(key: string, range?: { offset: number; length: number }): Promise<StoryFile['body']>
  },
  key: string,
  rangeHeader: string,
): Promise<StoryFile | null> {
  const size = await source.size(key)
  if (size === null) return null
  const range = parseByteRange(rangeHeader, size)
  if (range === 'unsatisfiable') {
    return { status: 416, headers: { 'Content-Range': `bytes */${size}` }, body: null }
  }
  const length = range ? range.end - range.start + 1 : size
  const body = await source.read(key, range ? { offset: range.start, length } : undefined)
  // Taken away between the two questions.
  if (!body) return null
  return {
    status: range ? 206 : 200,
    headers: {
      'Content-Length': String(length),
      ...(range ? { 'Content-Range': `bytes ${range.start}-${range.end}/${size}` } : {}),
    },
    body,
  }
}

export const bucketFiles = (bucket: StoryBucket): Parameters<typeof openStoryFile>[0] => ({
  size: async (key) => (await bucket.head(key))?.size ?? null,
  read: async (key, range) => (await bucket.get(key, range ? { range } : undefined))?.body ?? null,
})

/** Removes every file whose name begins with `prefix`, a page of names at a time. */
export async function removeFilesUnder(
  files: {
    list(options: { prefix: string }): Promise<{ blobs: { pathname: string }[] }>
    del(keys: string[]): Promise<void>
  },
  prefix: string,
): Promise<void> {
  for (;;) {
    // From the start each time: what was listed is gone by then.
    const { blobs } = await files.list({ prefix })
    // One driver lists by folder and not by name: never more than was asked for.
    const keys = blobs.map((one) => one.pathname).filter((key) => key.startsWith(prefix))
    if (!keys.length) return
    await files.del(keys)
  }
}
