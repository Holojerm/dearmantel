// Draws a square code (a QR code) for the printed question, so that no
// dependency is needed for the one place the product prints one. Bytes only,
// error level M, versions 1 to 6, which holds any address up to 106 bytes.
// Written from ISO/IEC 18004; the test compares it with codes a phone has read.

/** Check bytes in a block, blocks, and data bytes in a block, for versions 1 to 6 at level M. */
const VERSIONS = [
  [10, 1, 16],
  [16, 1, 28],
  [26, 1, 44],
  [18, 2, 32],
  [24, 2, 43],
  [16, 4, 27],
] as const

/** Multiplies in the field the code's arithmetic is done in. */
function times(a: number, b: number): number {
  let product = 0
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >> 7) * 0x11d)
    if ((b >> bit) & 1) product ^= a
  }
  return product
}

function checkBytes(data: number[], count: number): number[] {
  const divisor: number[] = Array.from({ length: count }, () => 0)
  divisor[count - 1] = 1
  let root = 1
  for (let step = 0; step < count; step++) {
    for (let index = 0; index < count; index++) {
      divisor[index] = times(divisor[index]!, root) ^ (divisor[index + 1] ?? 0)
    }
    root = times(root, 2)
  }
  const left: number[] = Array.from({ length: count }, () => 0)
  for (const byte of data) {
    const factor = byte ^ left.shift()!
    left.push(0)
    divisor.forEach((value, index) => (left[index]! ^= times(value, factor)))
  }
  return left
}

/** The bytes in the order they are drawn: data and check bytes, dealt block by block. */
function codewords(text: Uint8Array, version: number): number[] {
  const [checks, blocks, each] = VERSIONS[version - 1]!
  const bits = [0b0100, text.length, ...text]
    .map((value, index) => value.toString(2).padStart(index === 0 ? 4 : 8, '0'))
    .join('')
  const padded = `${bits}0000`.padEnd(Math.ceil((bits.length + 4) / 8) * 8, '0')
  const data = padded.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2))
  for (let pad = 0xec; data.length < blocks * each; pad ^= 0xec ^ 0x11) data.push(pad)
  const parts = Array.from({ length: blocks }, (_, block) =>
    data.slice(block * each, (block + 1) * each),
  )
  const ends = parts.map((part) => checkBytes(part, checks))
  const deal = (rows: number[][]) =>
    rows[0]!.flatMap((_, column) => rows.map((row) => row[column]!))
  return [...deal(parts), ...deal(ends)]
}

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
]

/** How hard a drawing is to read, by the standard's four counts: the lowest is used. */
function hardness(drawn: boolean[][]): number {
  const size = drawn.length
  const turned = drawn.map((_, x) => drawn.map((row) => row[x]!))
  let score = 0
  for (const line of [...drawn, ...turned]) {
    const text = line.map((dark) => (dark ? '1' : '0')).join('')
    for (const run of text.match(/0{5,}|1{5,}/g) ?? []) score += run.length - 2
    for (let at = 0; at + 11 <= size; at++) {
      const part = text.slice(at, at + 11)
      if (part === '10111010000' || part === '00001011101') score += 40
    }
  }
  for (let y = 1; y < size; y++) {
    for (let x = 1; x < size; x++) {
      const same = drawn[y]![x]
      if (same === drawn[y]![x - 1] && same === drawn[y - 1]![x] && same === drawn[y - 1]![x - 1]) {
        score += 3
      }
    }
  }
  const dark = drawn.flat().filter(Boolean).length / size ** 2
  return score + Math.floor(Math.abs(dark * 20 - 10)) * 10
}

/** The code as rows of squares, true for a dark one, without the empty edge it needs. */
export function squareCode(text: string): boolean[][] {
  const bytes = new TextEncoder().encode(text)
  const version = VERSIONS.findIndex(([, blocks, each]) => bytes.length + 2 <= blocks * each) + 1
  if (version === 0) throw new Error('square_code_too_long')
  const size = 17 + version * 4
  const drawn = Array.from({ length: size }, () => Array.from({ length: size }, () => false))
  // Squares that are part of the code's frame and carry nothing.
  const kept = drawn.map((row) => [...row])
  const set = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return
    drawn[y]![x] = dark
    kept[y]![x] = true
  }

  for (let at = 0; at < size; at++) {
    set(6, at, at % 2 === 0)
    set(at, 6, at % 2 === 0)
  }
  const ring = (cx: number, cy: number, reach: number, light: number[]) => {
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        set(cx + dx, cy + dy, !light.includes(Math.max(Math.abs(dx), Math.abs(dy))))
      }
    }
  }
  ring(3, 3, 4, [2, 4])
  ring(size - 4, 3, 4, [2, 4])
  ring(3, size - 4, 4, [2, 4])
  if (version > 1) ring(size - 7, size - 7, 2, [1])

  const format = (mask: number) => {
    // Level M is 00, so the five bits are the mask alone.
    let rest = mask
    for (let step = 0; step < 10; step++) rest = (rest << 1) ^ ((rest >> 9) * 0x537)
    const bits = ((mask << 10) | rest) ^ 0x5412
    const bit = (index: number) => ((bits >> index) & 1) === 1
    for (let index = 0; index < 6; index++) set(8, index, bit(index))
    set(8, 7, bit(6))
    set(8, 8, bit(7))
    set(7, 8, bit(8))
    for (let index = 9; index < 15; index++) set(14 - index, 8, bit(index))
    for (let index = 0; index < 8; index++) set(size - 1 - index, 8, bit(index))
    for (let index = 8; index < 15; index++) set(8, size - 15 + index, bit(index))
    set(8, size - 8, true)
  }
  format(0)

  const bits = codewords(bytes, version).flatMap((byte) =>
    Array.from({ length: 8 }, (_, index) => ((byte >> (7 - index)) & 1) === 1),
  )
  let next = 0
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5
    const upward = ((right + 1) & 2) === 0
    for (let step = 0; step < size; step++) {
      const y = upward ? size - 1 - step : step
      for (const x of [right, right - 1]) {
        if (!kept[y]![x]) drawn[y]![x] = bits[next++] ?? false
      }
    }
  }

  const turn = (mask: number) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!kept[y]![x] && MASKS[mask]!(x, y)) drawn[y]![x] = !drawn[y]![x]
      }
    }
    format(mask)
  }
  let best = 0
  let lowest = Infinity
  for (let mask = 0; mask < MASKS.length; mask++) {
    turn(mask)
    const score = hardness(drawn)
    if (score < lowest) [best, lowest] = [mask, score]
    // Turning the same squares twice puts them back.
    turn(mask)
  }
  turn(best)
  return drawn
}

/** The code as a drawing with the four squares of empty edge a camera needs. */
export function squareCodeSvg(text: string, label: string): string {
  const rows = squareCode(text)
  const side = rows.length + 8
  const path = rows
    .flatMap((row, y) => row.flatMap((dark, x) => (dark ? `M${x + 4} ${y + 4}h1v1h-1z` : [])))
    .join('')
  return `<svg class="square" viewBox="0 0 ${side} ${side}" role="img" aria-label="${label}" shape-rendering="crispEdges"><rect width="${side}" height="${side}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`
}
