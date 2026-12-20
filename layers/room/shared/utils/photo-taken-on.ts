// The day a photo was taken, read from what the camera wrote into the file,
// in the browser, before the photo is redrawn and that record is dropped
// (prepare-room-photo.ts). Only the day is kept: never the hour, the place or
// the camera. A photo with no such record has no day here, and is dated by
// the day it was added.
//
// It looks for the Exif block wherever the file keeps it (JPEG and HEIC both
// put the same TIFF structure after an `Exif\0\0` marker) and reads the
// first of these that holds a real date: DateTimeOriginal, DateTimeDigitized,
// then the file's own DateTime.

const TAG_EXIF_IFD = 0x8769
const TAG_DATE_TIME = 0x0132
const TAG_DATE_TIME_ORIGINAL = 0x9003
const TAG_DATE_TIME_DIGITIZED = 0x9004
const TYPE_ASCII = 2

/** 'YYYY-MM-DD', a calendar day with no time zone. */
export const PHOTO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/

/** True for a real calendar day from 1900 to next year. */
export function isPhotoDay(value: string, now = new Date()): boolean {
  const match = PHOTO_DAY.exec(value)
  if (!match) return false
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  if (year < 1900 || year > now.getUTCFullYear() + 1) return false
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

const MARKER = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00] // Exif\0\0

function markerAt(bytes: Uint8Array, at: number) {
  for (let index = 0; index < MARKER.length; index += 1) {
    if (bytes[at + index] !== MARKER[index]) return false
  }
  return true
}

/** The day in an Exif date ('2025:07:14 18:02:11'), or null. */
function dayOf(text: string, now: Date): string | null {
  const match = /^(\d{4}):(\d{2}):(\d{2})/.exec(text.trim())
  if (!match) return null
  const day = `${match[1]}-${match[2]}-${match[3]}`
  return isPhotoDay(day, now) ? day : null
}

/** The dates in one TIFF structure starting at `start`, or null if it is not one. */
function readTiff(bytes: Uint8Array, start: number, now: Date): string | null {
  if (start + 8 > bytes.length) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.length - start)
  const order = view.getUint16(0)
  if (order !== 0x4949 && order !== 0x4d4d) return null
  const little = order === 0x4949
  if (view.getUint16(2, little) !== 42) return null

  const u16 = (at: number) => (at + 2 <= view.byteLength ? view.getUint16(at, little) : null)
  const u32 = (at: number) => (at + 4 <= view.byteLength ? view.getUint32(at, little) : null)

  /** Each tag of the directory at `offset`, as [tag, entry position]. */
  function entries(offset: number): [number, number][] {
    const count = u16(offset)
    if (count === null || count > 512) return []
    const found: [number, number][] = []
    for (let index = 0; index < count; index += 1) {
      const entry = offset + 2 + index * 12
      const tag = u16(entry)
      if (tag === null || entry + 12 > view.byteLength) break
      found.push([tag, entry])
    }
    return found
  }

  function ascii(entry: number): string | null {
    if (u16(entry + 2) !== TYPE_ASCII) return null
    const length = u32(entry + 4)
    if (length === null || length < 10 || length > 64) return null
    const at = length <= 4 ? entry + 8 : u32(entry + 8)
    if (at === null || at + length > view.byteLength) return null
    let text = ''
    for (let index = 0; index < length; index += 1) {
      const code = view.getUint8(at + index)
      if (code === 0) break
      text += String.fromCharCode(code)
    }
    return text
  }

  const first = u32(4)
  if (first === null) return null
  const top = entries(first)
  const dates = new Map<number, string>()
  for (const [tag, entry] of top) {
    if (tag === TAG_DATE_TIME) {
      const text = ascii(entry)
      if (text) dates.set(tag, text)
    }
    if (tag === TAG_EXIF_IFD) {
      const pointer = u32(entry + 8)
      if (pointer === null) continue
      for (const [inner, innerEntry] of entries(pointer)) {
        if (inner !== TAG_DATE_TIME_ORIGINAL && inner !== TAG_DATE_TIME_DIGITIZED) continue
        const text = ascii(innerEntry)
        if (text) dates.set(inner, text)
      }
    }
  }
  for (const tag of [TAG_DATE_TIME_ORIGINAL, TAG_DATE_TIME_DIGITIZED, TAG_DATE_TIME]) {
    const text = dates.get(tag)
    const day = text ? dayOf(text, now) : null
    if (day) return day
  }
  return null
}

/** The day the photo in these bytes was taken, as 'YYYY-MM-DD', or null. */
export function photoTakenOn(bytes: Uint8Array, now = new Date()): string | null {
  for (let at = 0; at + MARKER.length < bytes.length; at += 1) {
    if (bytes[at] !== 0x45 || !markerAt(bytes, at)) continue
    const day = readTiff(bytes, at + MARKER.length, now)
    if (day) return day
  }
  return null
}

/**
 * How much of a JPEG holds its Exif block. The block is an APP1 segment, which
 * cannot pass 64 KiB, and cameras write it straight after the file's start
 * (after a JFIF segment at most), so the rest of a 5 MB original is picture.
 */
export const JPEG_HEAD_BYTES = 256 * 1024

/**
 * The day the photo in this file was taken, reading as little of it as it
 * can: the head of a JPEG, and the whole of anything else (a HEIC keeps its
 * Exif wherever its index points, which can be after the picture).
 */
export async function photoFileTakenOn(file: Blob, now = new Date()): Promise<string | null> {
  const head = new Uint8Array(await file.slice(0, JPEG_HEAD_BYTES).arrayBuffer())
  const jpeg = head[0] === 0xff && head[1] === 0xd8
  if (jpeg || file.size <= head.length) return photoTakenOn(head, now)
  return photoTakenOn(new Uint8Array(await file.arrayBuffer()), now)
}
