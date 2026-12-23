// Records somebody, so that nothing they say is lost: every few seconds what was
// said is kept in the browser and sent. One answer is an ordered list of parts,
// a part for each time the recorder starts: a phone that rings, a page that is
// put away and a rest all end one. Each part plays by itself.
//
//   idle → asking → recording ⇄ resting
//                      ↓ (finish)      ↓ (the microphone went, the page was hidden)
//                   finishing → finished   stopped → recording, or finish
//
// `asking` is the browser's own question about the microphone.

import {
  STORY_ANSWER_SECONDS_MAX,
  STORY_PIECE_SECONDS,
  type StoryAudioType,
} from '../../shared/utils/story-types'
import { barOf, HEARD_FROM, loudness, QUIET_SECONDS } from '../utils/hearing'
import { createPieceSender, type PieceSender } from '../utils/piece-sender'
import { forgetPiece, keepPiece } from '../utils/piece-store'

export type RecorderState =
  | 'idle'
  | 'asking'
  | 'recording'
  | 'resting'
  | 'stopped'
  | 'finishing'
  | 'finished'
export type RecorderTrouble =
  /** They, or the browser before them, said no to the microphone. */
  | 'refused'
  /** There is none, or another app has it. */
  | 'no-microphone'
  /** This browser cannot record. */
  | 'cannot'

export interface RecordedPart {
  id: string
  seconds: number
}

/**
 * AAC first: every phone plays it, and an old iPhone does not play WebM. A
 * browser that can make neither says so by leaving the list empty.
 */
const TYPES: [string, StoryAudioType][] = [
  ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'],
  ['audio/webm;codecs=opus', 'audio/webm'],
  ['audio/mp4', 'audio/mp4'],
  ['audio/ogg;codecs=opus', 'audio/ogg'],
]
const BITS = 48_000
const WARN_SECONDS = 5 * 60
/** A phone mutes the microphone for a moment when a headset is plugged in. */
const MUTED_FOR = 1_500

export function useStoryRecorder(options: {
  /** Where this answer's parts go: '/api/tell/answers/<id>'. Called once, before the first. */
  answer: () => Promise<string>
  /** Parts told before, when they go on with something. */
  first?: number
  /** Seconds in those. */
  before?: number
}) {
  const state = ref<RecorderState>('idle')
  const trouble = ref<RecorderTrouble | null>(null)
  const failure = ref<string | null>(null)
  /** 0 to 1. */
  const level = ref(0)
  const quiet = ref(false)
  /** The connection is down. What is said goes on being kept here. */
  const offline = ref(false)
  const seconds = ref(options.before ?? 0)
  const parts = ref<RecordedPart[]>([])
  const nearlyFull = computed(() => seconds.value >= STORY_ANSWER_SECONDS_MAX - WARN_SECONDS)

  let base: string | null = null
  let position = options.first ?? 0
  let stream: MediaStream | null = null
  let context: AudioContext | null = null
  let recorder: MediaRecorder | null = null
  let sender: PieceSender | null = null
  let screen: { release: () => Promise<void> } | null = null
  let ticking: ReturnType<typeof setInterval> | null = null
  let mutedFor: ReturnType<typeof setTimeout> | null = null
  /** Ends the part being recorded and resolves once the server has all of it. */
  let ending: Promise<void> | null = null
  let end: (() => Promise<void>) | null = null

  async function listen(): Promise<boolean> {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        // A quiet voice across a table is made louder. Nothing else is done to it.
        audio: { autoGainControl: true, echoCancellation: false, noiseSuppression: false },
      })
      return true
    } catch (error) {
      const name = (error as { name?: string } | null)?.name
      trouble.value =
        name === 'NotAllowedError' || name === 'SecurityError' ? 'refused' : 'no-microphone'
      return false
    }
  }

  function letGo() {
    if (ticking) clearInterval(ticking)
    if (mutedFor) clearTimeout(mutedFor)
    ticking = null
    mutedFor = null
    for (const track of stream?.getTracks() ?? []) track.stop()
    stream = null
    void context?.close().catch(() => {})
    context = null
    void screen?.release().catch(() => {})
    screen = null
    level.value = 0
    quiet.value = false
  }

  /** Watches how loud it is. Returns whether anything was heard since it began. */
  function hearing(source: MediaStream) {
    context = new AudioContext()
    const analyser = context.createAnalyser()
    analyser.fftSize = 1024
    context.createMediaStreamSource(source).connect(analyser)
    const samples = new Uint8Array(analyser.fftSize)
    // A phone starts it asleep until something was pressed. Something just was.
    void context.resume().catch(() => {})
    const startedAt = performance.now()
    const before = seconds.value
    let heard = false
    let lastHeard = startedAt
    ticking = setInterval(() => {
      const now = performance.now()
      if (context?.state === 'running') {
        analyser.getByteTimeDomainData(samples)
        const loud = loudness(samples)
        level.value = barOf(loud)
        if (loud >= HEARD_FROM) {
          heard = true
          lastHeard = now
        }
        quiet.value = now - lastHeard > QUIET_SECONDS * 1000
      } else {
        // Nothing can be said about a room that cannot be measured.
        heard = true
        lastHeard = now
      }
      seconds.value = before + (now - startedAt) / 1000
      if (seconds.value >= STORY_ANSWER_SECONDS_MAX) void finish()
    }, 100)
    return { heard: () => heard, lasted: () => (performance.now() - startedAt) / 1000 }
  }

  async function record(): Promise<void> {
    if (['asking', 'recording', 'finishing'].includes(state.value)) return
    const from = state.value
    state.value = 'asking'
    trouble.value = null
    failure.value = null
    const type = TYPES.find(
      ([full]) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(full),
    )
    const back = () => {
      letGo()
      state.value = from === 'resting' || from === 'stopped' ? 'stopped' : 'idle'
    }
    if (!type || !navigator.mediaDevices) {
      trouble.value = 'cannot'
      return back()
    }
    if (!(await listen())) return back()
    try {
      base ??= await options.answer()
      const part = await $fetch<{ id: string }>(`${base}/parts`, {
        method: 'POST',
        body: { position, type: type[1] },
      })
      begin(stream!, type[0], part.id)
      position += 1
      state.value = 'recording'
    } catch (error) {
      failure.value = apiErrorMessage(
        error,
        'We cannot start just now. Is this connected to the internet? Try again.',
      )
      back()
    }
  }

  function begin(source: MediaStream, type: string, id: string) {
    const url = `${base}/parts/${id}`
    const sending = createPieceSender({
      put: async (index, piece) => {
        const { next } = await $fetch<{ next: number }>(`${url}/pieces`, {
          method: 'PUT',
          query: { index },
          body: piece,
          headers: { 'Content-Type': 'application/octet-stream' },
          retry: 0,
          timeout: 30_000,
        })
        return next
      },
      arrived: (index) => void forgetPiece(id, index),
      waiting: (now) => (offline.value = now),
    })
    sender = sending
    let index = 0
    const machine = new MediaRecorder(source, { mimeType: type, audioBitsPerSecond: BITS })
    recorder = machine
    const room = hearing(source)
    let lasted = 0
    machine.ondataavailable = ({ data }) => {
      if (!data.size) return
      const at = index++
      void keepPiece(id, at, data)
      sending.add(at, data)
    }
    const stopped = new Promise<void>((resolve) => {
      machine.onstop = () => resolve()
    })
    // The last piece arrives after the recorder was told to stop.
    end = async () => {
      lasted = room.lasted()
      const heard = room.heard()
      if (machine.state !== 'inactive') machine.stop()
      await stopped
      letGo()
      await sending.sent()
      let kept = false
      await untilThrough(async () => {
        const closed = await $fetch<{ kept: boolean }>(`${url}/close`, {
          method: 'POST',
          body: { seconds: lasted, heard },
          retry: 0,
        })
        kept = closed.kept
      })
      if (kept) parts.value = [...parts.value, { id, seconds: lasted }]
    }
    machine.start(STORY_PIECE_SECONDS * 1000)
    const [track] = source.getAudioTracks()
    track?.addEventListener('ended', () => interrupted(machine))
    track?.addEventListener('mute', () => {
      mutedFor = setTimeout(() => interrupted(machine), MUTED_FOR)
    })
    track?.addEventListener('unmute', () => mutedFor && clearTimeout(mutedFor))
    void navigator.wakeLock
      ?.request('screen')
      .then((lock) => {
        if (stream) screen = lock
        else void lock.release()
      })
      .catch(() => {})
  }

  /** Again until it is through: only a plain no from the server ends it. */
  async function untilThrough(work: () => Promise<unknown>) {
    for (;;) {
      try {
        await work()
        offline.value = false
        return
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode ?? 0
        if (status >= 400 && status < 500 && status !== 429) throw error
        offline.value = true
        await new Promise((resolve) => setTimeout(resolve, 3_000))
      }
    }
  }

  const endPart = () => {
    ending ??= (end?.() ?? Promise.resolve()).finally(() => {
      ending = null
      end = null
      recorder = null
      sender = null
    })
    return ending
  }

  /** The phone took the microphone, or the page went out of sight. */
  function interrupted(machine: MediaRecorder) {
    if (machine !== recorder || state.value !== 'recording') return
    state.value = 'stopped'
    void endPart().catch(couldNot)
  }
  function couldNot(error: unknown) {
    letGo()
    failure.value = apiErrorMessage(error, 'Some of it could not be sent. What arrived is kept.')
  }

  async function rest() {
    if (state.value !== 'recording') return
    state.value = 'resting'
    await endPart().catch(couldNot)
  }

  async function finish(): Promise<void> {
    if (!['recording', 'resting', 'stopped'].includes(state.value)) return
    state.value = 'finishing'
    await endPart().catch(couldNot)
    state.value = 'finished'
  }

  const hidden = () => {
    if (document.visibilityState === 'hidden' && recorder) interrupted(recorder)
  }
  onMounted(() => document.addEventListener('visibilitychange', hidden))
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', hidden)
    if (recorder && recorder.state !== 'inactive') recorder.stop()
    sender?.stop()
    letGo()
  })

  return {
    state: readonly(state),
    trouble: readonly(trouble),
    failure: readonly(failure),
    level: readonly(level),
    quiet: readonly(quiet),
    offline: readonly(offline),
    seconds: readonly(seconds),
    nearlyFull,
    parts: readonly(parts),
    /** Where a part after these would go. */
    next: () => position,
    record,
    rest,
    finish,
  }
}
