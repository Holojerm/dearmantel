// The day a photo was taken, read from what the camera wrote into the file.

import { describe, expect, it } from 'vitest'

import {
  JPEG_HEAD_BYTES,
  isPhotoDay,
  photoFileTakenOn,
  photoTakenOn,
} from '../shared/utils/photo-taken-on'
import { roomPhotoDay } from '../shared/utils/room-issue'

const NOW = new Date(Date.UTC(2026, 11, 16))

interface Dates {
  dateTime?: string
  original?: string
  digitized?: string
}

/** A JPEG's opening with an Exif block holding these dates, in either byte order. */
function jpeg(dates: Dates, little = true): Uint8Array {
  const top: [number, string | 'exif'][] = []
  if (dates.dateTime) top.push([0x0132, dates.dateTime])
  const inner: [number, string][] = []
  if (dates.original) inner.push([0x9003, dates.original])
  if (dates.digitized) inner.push([0x9004, dates.digitized])
  if (inner.length) top.push([0x8769, 'exif'])

  const size = 8 + (2 + top.length * 12 + 4) + (2 + inner.length * 12 + 4) + 20 * 3
  const tiff = new DataView(new ArrayBuffer(size))
  tiff.setUint16(0, little ? 0x4949 : 0x4d4d)
  tiff.setUint16(2, 42, little)
  tiff.setUint32(4, 8, little)
  const innerAt = 8 + 2 + top.length * 12 + 4
  let text = innerAt + 2 + inner.length * 12 + 4

  function directory(at: number, tags: [number, string | 'exif'][]) {
    tiff.setUint16(at, tags.length, little)
    tags.forEach(([tag, value], index) => {
      const entry = at + 2 + index * 12
      tiff.setUint16(entry, tag, little)
      if (value === 'exif') {
        tiff.setUint16(entry + 2, 4, little)
        tiff.setUint32(entry + 4, 1, little)
        tiff.setUint32(entry + 8, innerAt, little)
        return
      }
      tiff.setUint16(entry + 2, 2, little)
      tiff.setUint32(entry + 4, value.length + 1, little)
      tiff.setUint32(entry + 8, text, little)
      for (let char = 0; char < value.length; char += 1) {
        tiff.setUint8(text + char, value.charCodeAt(char))
      }
      text += 20
    })
  }
  directory(8, top)
  directory(innerAt, inner)

  const head = [0xff, 0xd8, 0xff, 0xe1, 0x00, 0x00, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00]
  const bytes = new Uint8Array(head.length + size + 4)
  bytes.set(head)
  bytes.set(new Uint8Array(tiff.buffer), head.length)
  bytes.set([0xff, 0xd9], head.length + size)
  return bytes
}

describe('the day a photo was taken', () => {
  it('reads the day the shutter was pressed, in either byte order', () => {
    expect(photoTakenOn(jpeg({ original: '2025:07:14 18:02:11' }), NOW)).toBe('2025-07-14')
    expect(photoTakenOn(jpeg({ original: '2025:07:14 18:02:11' }, false), NOW)).toBe('2025-07-14')
  })

  it('prefers the shutter, then the scan, then the file', () => {
    const all = {
      dateTime: '2026:01:02 09:00:00',
      digitized: '2019:05:06 09:00:00',
      original: '2019:05:04 09:00:00',
    }
    expect(photoTakenOn(jpeg(all), NOW)).toBe('2019-05-04')
    expect(photoTakenOn(jpeg({ ...all, original: undefined }), NOW)).toBe('2019-05-06')
    expect(photoTakenOn(jpeg({ dateTime: all.dateTime }), NOW)).toBe('2026-01-02')
  })

  it('passes over a date that is not a real day', () => {
    const blank = { original: '0000:00:00 00:00:00', dateTime: '2024:02:30 00:00:00' }
    expect(photoTakenOn(jpeg(blank), NOW)).toBeNull()
    expect(photoTakenOn(jpeg({ ...blank, digitized: '2024:02:29 08:00:00' }), NOW)).toBe(
      '2024-02-29',
    )
    expect(photoTakenOn(jpeg({ original: '2031:01:01 00:00:00' }), NOW)).toBeNull()
  })

  it('has no day for a photo with no record, or bytes that are not a photo', () => {
    expect(photoTakenOn(jpeg({}), NOW)).toBeNull()
    expect(photoTakenOn(new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), NOW)).toBeNull()
    expect(photoTakenOn(new TextEncoder().encode('Exif\0\0MM\0*'), NOW)).toBeNull()
    expect(photoTakenOn(new Uint8Array(0), NOW)).toBeNull()
  })

  it('finds the day in the head of a large JPEG, and reads no further', async () => {
    const head = jpeg({ original: '2025:07:14 18:02:11' })
    const original = new Uint8Array(5 * 1024 * 1024)
    original.set(head)
    expect(await photoFileTakenOn(new Blob([original]), NOW)).toBe('2025-07-14')

    // A record past the head is not one a camera writes: it is not looked for.
    const late = new Uint8Array(JPEG_HEAD_BYTES + head.length)
    late.set([0xff, 0xd8, 0xff, 0xd9])
    late.set(head, JPEG_HEAD_BYTES)
    expect(await photoFileTakenOn(new Blob([late]), NOW)).toBeNull()
  })

  it('reads the whole of a file that is not a JPEG, wherever its record is', async () => {
    // From the Exif marker on, past the JPEG's own opening.
    const record = jpeg({ original: '2025:07:14 18:02:11' }).subarray(6)
    const heic = new Uint8Array(JPEG_HEAD_BYTES * 2)
    heic.set(new TextEncoder().encode('\0\0\0\x18ftypheic'))
    heic.set(record, JPEG_HEAD_BYTES + 16)
    expect(await photoFileTakenOn(new Blob([heic]), NOW)).toBe('2025-07-14')
    expect(await photoFileTakenOn(new Blob([jpeg({})]), NOW)).toBeNull()
  })

  it('takes only real days from 1900 to next year', () => {
    expect(isPhotoDay('2026-12-16', NOW)).toBe(true)
    expect(isPhotoDay('2027-01-01', NOW)).toBe(true)
    expect(isPhotoDay('2028-01-01', NOW)).toBe(false)
    expect(isPhotoDay('1899-12-31', NOW)).toBe(false)
    expect(isPhotoDay('2026-02-29', NOW)).toBe(false)
    expect(isPhotoDay('2026-1-5', NOW)).toBe(false)
  })
})

describe('the day written under a photo', () => {
  const added = '2026-11-02T10:00:00.000Z'

  it('is the day it was taken, with the year when that was another year', () => {
    expect(roomPhotoDay({ takenOn: '2026-10-28', createdAt: added })).toBe('28 October')
    expect(roomPhotoDay({ takenOn: '2019-07-14', createdAt: added })).toBe('14 July 2019')
  })

  it('is the day it was added when nobody knows when it was taken', () => {
    expect(roomPhotoDay({ takenOn: null, createdAt: added })).toBe('2 November')
    expect(roomPhotoDay({ takenOn: '2019-07-14', createdAt: added }, null)).toBe('2 November')
  })
})
