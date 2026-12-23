// What was told before the page closed: sends what this browser still has of
// each part that never ended, then ends it, so that all of it can be heard.

import { STORY_PIECE_SECONDS, type ToldView } from '../../shared/utils/story-types'
import type { RecordedPart } from '../composables/useStoryRecorder'
import { createPieceSender } from './piece-sender'
import { forgetPiece, piecesKept } from './piece-store'

export async function finishParts(
  base: string,
  told: Pick<ToldView, 'parts'>,
): Promise<RecordedPart[]> {
  const parts: RecordedPart[] = []
  for (const part of told.parts) {
    if (part.closed) {
      parts.push({ id: part.id, seconds: part.seconds })
      continue
    }
    const url = `${base}/parts/${part.id}`
    const kept = await piecesKept(part.id)
    const sender = createPieceSender({
      put: async (index, piece) =>
        (
          await $fetch<{ next: number }>(`${url}/pieces`, {
            method: 'PUT',
            query: { index },
            body: piece,
            headers: { 'Content-Type': 'application/octet-stream' },
            retry: 0,
          })
        ).next,
      arrived: (index) => void forgetPiece(part.id, index),
    })
    let pieces = part.next
    for (const { index, piece } of kept) {
      // Only what follows on: a hole would spoil the rest.
      if (index !== pieces) continue
      sender.add(index, piece)
      pieces += 1
    }
    await sender.sent()
    const seconds = pieces * STORY_PIECE_SECONDS
    const { kept: some } = await $fetch<{ kept: boolean }>(`${url}/close`, {
      method: 'POST',
      body: { seconds, heard: true },
    })
    if (some) parts.push({ id: part.id, seconds })
  }
  return parts
}
