// Sends the pieces of a recording, in order and one at a time, for as long as
// it takes: a lost connection is waited out, and nothing is dropped because of
// one. Only the server saying no ends it.

/** After the first failures the wait grows, up to the last of these. */
const WAITS = [1_000, 2_000, 4_000, 8_000, 15_000]

export interface PieceSender {
  add(index: number, piece: Blob): void
  /** Resolves when everything added has arrived, and rejects when it was refused. */
  sent(): Promise<void>
  /** Leaves off, for good. What was not sent stays in the browser. */
  stop(): void
}

export interface PieceSenderOptions {
  /** Puts one piece on the server and answers with the index it wants next. */
  put: (index: number, piece: Blob) => Promise<number>
  /** One arrived: it need not be kept here any more. */
  arrived?: (index: number) => void
  /** The connection went, or is back. */
  waiting?: (now: boolean) => void
  wait?: (ms: number) => Promise<void>
}

const statusOf = (error: unknown) =>
  Number((error as { statusCode?: unknown; status?: unknown } | null)?.statusCode ?? 0)
/** The server heard us and said no. Too often (429) is not that: it passes. */
const refused = (error: unknown) => {
  const status = statusOf(error)
  return status >= 400 && status < 500 && status !== 408 && status !== 429
}

export function createPieceSender(options: PieceSenderOptions): PieceSender {
  const wait = options.wait ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const pieces = new Map<number, Blob>()
  let next: number | null = null
  let stopped = false
  let failed: unknown = null
  let running: Promise<void> | null = null

  async function run() {
    let failures = 0
    while (!stopped && pieces.size) {
      const index = Math.min(...pieces.keys())
      try {
        const wanted = await options.put(index, pieces.get(index)!)
        if (failures) options.waiting?.(false)
        failures = 0
        // It has one or more of these already, from before the connection went.
        for (const sent of [...pieces.keys()].filter((one) => one < wanted)) {
          pieces.delete(sent)
          options.arrived?.(sent)
        }
        if (wanted <= index) {
          // It is missing one we no longer have. Going on would leave a hole.
          throw Object.assign(new Error('A piece is missing.'), { statusCode: 409 })
        }
        next = wanted
      } catch (error) {
        if (refused(error)) {
          failed = error
          return
        }
        if (!failures) options.waiting?.(true)
        await wait(WAITS[Math.min(failures, WAITS.length - 1)]!)
        failures += 1
      }
    }
  }

  const start = () => {
    running ??= run().finally(() => {
      running = null
    })
    return running
  }

  return {
    add(index, piece) {
      if (stopped || failed || (next !== null && index < next)) return
      pieces.set(index, piece)
      void start()
    },
    async sent() {
      while (pieces.size && !failed && !stopped) await start()
      if (failed) throw failed
    },
    stop() {
      stopped = true
    },
  }
}
