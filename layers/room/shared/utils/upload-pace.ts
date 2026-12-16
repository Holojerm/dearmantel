// How the family room sends a batch of photos when quick upload is on: a few
// at a time rather than one after another, and again after a short wait when
// what went wrong was the connection or the server, not the photo. Pure, so
// layers/room/test/upload-pace.test.ts drives it without a browser.

/** Photos on their way at once: enough to keep a phone's connection busy, not so many it chokes. */
export const UPLOAD_AT_ONCE = 3
/** Tries per photo per room before it is shown as failed with Try again. */
export const UPLOAD_ATTEMPTS = 3
/** The longest wait between tries, whatever the server asks for. */
const WAIT_MAX_MS = 60_000

export interface Gate {
  /** Runs `task` once fewer than the gate's limit are running, first come first served. */
  run<T>(task: () => Promise<T>): Promise<T>
  /** How many tasks are running now. */
  readonly running: number
}

/** Lets at most `limit` tasks run at once. A task that ends hands its place to the next in line. */
export function createGate(limit: number): Gate {
  let running = 0
  const waiting: (() => void)[] = []
  return {
    get running() {
      return running
    },
    async run<T>(task: () => Promise<T>): Promise<T> {
      if (running < limit) running += 1
      else await new Promise<void>((resolve) => waiting.push(resolve))
      try {
        return await task()
      } finally {
        const next = waiting.shift()
        if (next) next()
        else running -= 1
      }
    },
  }
}

/** The HTTP status a request failed with, or 0 when no answer came back at all. */
export function failedStatus(error: unknown): number {
  if (typeof error !== 'object' || error === null) return 0
  const { status, statusCode } = error as { status?: unknown; statusCode?: unknown }
  if (typeof status === 'number') return status
  if (typeof statusCode === 'number') return statusCode
  return 0
}

interface Answered {
  response?: { headers?: { get?: (name: string) => string | null } }
}

/** Seconds the server asked to wait (its Retry-After header), when it said. */
export function retryAfterSeconds(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const raw = (error as Answered).response?.headers?.get?.('retry-after')
  const seconds = raw ? Number(raw) : Number.NaN
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined
}

/**
 * Whether trying again could help. No answer, a timeout, too many at once, or
 * the server's own trouble: yes. Any other refusal is about the photo or the
 * room (too large, the room is full or closed) and would only be refused again.
 */
export function worthTryingAgain(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500
}

/** How long to wait after try number `attempt`: what the server asked, else 1, 2, 4 seconds. */
export function waitBeforeNextTry(attempt: number, askedSeconds?: number): number {
  if (askedSeconds) return Math.min(askedSeconds * 1000, WAIT_MAX_MS)
  return Math.min(1000 * 2 ** (attempt - 1), WAIT_MAX_MS)
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export interface RetryOptions {
  attempts?: number
  /** How to wait between tries. Tests pass one that does not. */
  wait?: (ms: number) => Promise<void>
}

/**
 * Sends, and sends again while it is worth it, up to `attempts` tries. The
 * upload's key makes a repeat of a photo the server already took add nothing.
 * Throws the last failure.
 */
export async function sendWithRetries<T>(
  send: () => Promise<T>,
  { attempts = UPLOAD_ATTEMPTS, wait = pause }: RetryOptions = {},
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await send()
    } catch (error) {
      if (attempt >= attempts || !worthTryingAgain(failedStatus(error))) throw error
      await wait(waitBeforeNextTry(attempt, retryAfterSeconds(error)))
    }
  }
}
