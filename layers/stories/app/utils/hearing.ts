// How loud the room is, from 0 to 1, for the bar that moves with a voice and
// for noticing that there is none.

/** Below this, a phone on a table hears only the room. */
export const HEARD_FROM = 0.015
/** Nothing for this long, and the page says so. */
export const QUIET_SECONDS = 10

/** From the samples of one moment, centred on 128: how far they swing. */
export function loudness(samples: Uint8Array): number {
  let sum = 0
  for (const sample of samples) sum += ((sample - 128) / 128) ** 2
  return samples.length ? Math.sqrt(sum / samples.length) : 0
}

/** A voice across a table fills most of the bar; one close by never overfills it. */
export const barOf = (level: number) => Math.min(1, Math.sqrt(level / 0.25))
