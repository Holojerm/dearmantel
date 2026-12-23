// The pieces of a recording that have not reached the server yet, kept in this
// browser so that a flat battery or a closed page loses at most the last few
// seconds. They go as soon as they arrive, and after a week in any case. Where
// a browser keeps nothing (a private window), recording works without this.

import { STORY_OPEN_DAYS } from '../../shared/utils/story-types'

const STORE = 'pieces'
interface KeptPiece {
  key: string
  part: string
  index: number
  piece: Blob
  at: number
}
const keyOf = (part: string, index: number) => `${part}/${index}`

const asked = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

let opened: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('dearmantel-stories', 1)
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore(STORE, { keyPath: 'key' })
      store.createIndex('part', 'part')
      store.createIndex('at', 'at')
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  return opened
}

async function using<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => Promise<T>,
): Promise<T | null> {
  try {
    const db = await open()
    return await work(db.transaction(STORE, mode).objectStore(STORE))
  } catch {
    opened = null
    return null
  }
}

export const keepPiece = (part: string, index: number, piece: Blob) =>
  using('readwrite', (store) =>
    asked(
      store.put({
        key: keyOf(part, index),
        part,
        index,
        piece,
        at: Date.now(),
      } satisfies KeptPiece),
    ),
  )

export const forgetPiece = (part: string, index: number) =>
  using('readwrite', (store) => asked(store.delete(keyOf(part, index))))

export async function piecesKept(part: string): Promise<{ index: number; piece: Blob }[]> {
  const found = await using('readonly', (store) =>
    asked(store.index('part').getAll(part) as IDBRequest<KeptPiece[]>),
  )
  return (found ?? []).sort((a, b) => a.index - b.index)
}

/** The same limit as the server has for what was never given. */
export const forgetOldPieces = () =>
  using('readwrite', async (store) => {
    const before = Date.now() - STORY_OPEN_DAYS * 24 * 60 * 60 * 1000
    const old = await asked(store.index('at').getAllKeys(IDBKeyRange.upperBound(before)))
    for (const key of old) store.delete(key)
  })
