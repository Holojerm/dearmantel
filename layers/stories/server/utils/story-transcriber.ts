// Writes down what a recording says, word for word: Whisper, on Cloudflare,
// where the recording already is. Off unless NUXT_STORIES_TRANSCRIBE is set,
// because it is one more thing done with somebody's voice and the privacy page
// has to say so first. It is never followed by a second machine that tidies.
//
// On silence this engine invents sentences. So a part in which the recorder
// heard nothing is never sent, and what the engine itself doubts was speech is
// written down as nothing heard.

import type { StorySentence } from '../../shared/utils/story-types'
import type { StoryStore } from './story-answers'
import type { StoryPartRow } from '../db/schema'

export const NOTHING_HEARD = '(nothing heard)'
/** Above this the engine is saying that nobody was speaking. */
const NO_SPEECH = 0.6
const MODEL = '@cf/openai/whisper-large-v3-turbo'

/** A silence this long, in seconds, is where the person stopped and began again. */
const PAUSE = 1.5

interface Heard {
  text: string
  seconds: number
  until: number
}
export type Transcriber = (audio: Uint8Array) => Promise<Heard[]>

interface WhisperAnswer {
  result?: { segments?: { start?: number; end?: number; text?: string; no_speech_prob?: number }[] }
}

export function whisper(
  config: { account: string; token: string },
  toBase64: (bytes: Uint8Array) => string,
  fetcher: typeof fetch = fetch,
): Transcriber {
  return async (audio) => {
    const response = await fetcher(
      `https://api.cloudflare.com/client/v4/accounts/${config.account}/ai/run/${MODEL}`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
        // `vad_filter` drops silence before it is listened to.
        body: JSON.stringify({ audio: toBase64(audio), task: 'transcribe', vad_filter: true }),
      },
    )
    if (!response.ok) throw new Error(`story_transcribe_http_${response.status}`)
    const { result } = (await response.json()) as WhisperAnswer
    return (result?.segments ?? []).flatMap((segment) => {
      const text = segment.text?.trim()
      if (!text) return []
      const spoken = (segment.no_speech_prob ?? 0) <= NO_SPEECH
      const seconds = Math.max(0, segment.start ?? 0)
      const until = segment.end ?? seconds
      return [{ text: spoken ? text : NOTHING_HEARD, seconds, until }]
    })
  }
}

/** Every part of an answer, in order, as sentences that know where they are in the recording. */
export async function hear(
  store: Pick<StoryStore, 'get'>,
  parts: StoryPartRow[],
  transcribe: Transcriber,
): Promise<StorySentence[]> {
  const sentences: StorySentence[] = []
  for (const [part, row] of parts.entries()) {
    const audio = row.heard && row.storageKey ? await store.get(row.storageKey) : null
    const heard = audio ? await transcribe(audio) : [{ text: NOTHING_HEARD, seconds: 0, until: 0 }]
    // A new part is a new beginning, and so is a pause of their own.
    let quietSince = -PAUSE
    for (const { text, seconds, until } of heard) {
      const fresh = seconds - quietSince >= PAUSE
      quietSince = until
      const last = sentences.at(-1)
      if (text === NOTHING_HEARD && last?.text === text) continue
      sentences.push({ text, at: { part, seconds }, ...(fresh ? { para: true as const } : {}) })
    }
  }
  return sentences
}
