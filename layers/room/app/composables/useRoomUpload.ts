// Uploads to a family room. A family batch is tens of photos, so they go a few
// at a time (UPLOAD_AT_ONCE): enough to keep a phone's connection busy, not so
// many that a weak one times out. Each is made smaller just before it goes,
// one at a time, so a phone holds only a few full-size pictures in memory.
//
// A photo can go to several of the person's rooms. It is made smaller once and
// sent to each room's own address at the same time, so each room decides for
// itself (who is in it, what it can hold) and keeps its own copy. One room
// refusing does not stop the others. A photo the connection or the server
// dropped is sent again on its own before it is shown as failed, and trying
// again by hand sends only to the rooms that did not take it: the upload's key
// goes with every request, and the server answers a repeat with the photo
// already there.
//
// Each photo has its own caption box, with its small copy beside it, while it
// goes up: a caption typed before the photo is sent goes with it, and one
// typed after is saved to every room that has it.

import type { RoomPhoto } from '../../shared/utils/room-types'
import { UPLOAD_AT_ONCE, createGate, sendWithRetries } from '../../shared/utils/upload-pace'

export interface RoomUploadRoom {
  id: string
  name: string
  status: 'waiting' | 'done' | 'failed'
  error?: string
  /** The photo this room made of it, once it has one: where a later caption is saved. */
  photoId?: string
  /** The caption this room's copy has, as far as this page knows. */
  caption?: string
}

export interface RoomUploadItem {
  key: string
  name: string
  status: 'waiting' | 'uploading' | 'done' | 'failed'
  /** Why the file itself could not be used. A room's own refusal is on the room. */
  error?: string
  rooms: RoomUploadRoom[]
  /** False when the file could not be read: there is nothing to send again. */
  canRetry: boolean
  /** The small copy, shown beside the caption box. */
  preview?: string
  /** The caption as typed, which can change while the photo goes up. */
  caption: string
  /** What became of the last caption saved after the photo went up. */
  captionState?: 'saving' | 'saved' | 'failed'
}

export interface RoomUploadPlan {
  /** Where the photos go. Left out, the room the page is for. */
  rooms?: { id: string; name: string }[]
  /** An album of the page's own room. The other rooms get the photo in no album. */
  albumId?: string | null
  caption?: string
}

// The small copy as a data: address: the page's content policy lets an image
// come from data: but not from blob:, and a grid-sized JPEG is small.
const previewOf = (thumb: Blob) =>
  new Promise<string | undefined>((resolve) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : undefined)
    reader.onerror = () => resolve(undefined)
    reader.readAsDataURL(thumb)
  })

interface Prepared {
  full: Blob
  thumb: Blob
  width: number
  height: number
  takenOn: string | null
}
interface Job {
  file: File
  item: RoomUploadItem
  albumId: string | null
  prepared?: Prepared
}

export function useRoomUpload(
  family: { id: string; name: () => string },
  onUploaded: () => unknown,
) {
  const items = ref<RoomUploadItem[]>([])
  const busy = computed(() =>
    items.value.some((item) => item.status === 'waiting' || item.status === 'uploading'),
  )
  // Files stay here, outside what the page watches, until every room has them.
  const jobs = new Map<string, Job>()
  // The photos on their way at once, and the one being made smaller.
  const onTheWay = createGate(UPLOAD_AT_ONCE)
  const preparing = createGate(1)

  async function send(job: Job, room: RoomUploadRoom, prepared: Prepared) {
    // The caption as it is now, so one typed while the photo waited goes with it.
    const caption = job.item.caption.trim()
    const form = new FormData()
    form.append('file', prepared.full, 'photo.jpg')
    form.append('thumb', prepared.thumb, 'thumb.jpg')
    form.append('width', String(prepared.width))
    form.append('height', String(prepared.height))
    form.append('uploadId', job.item.key)
    if (caption) form.append('caption', caption)
    if (prepared.takenOn) form.append('takenOn', prepared.takenOn)
    if (job.albumId && room.id === family.id) form.append('albumId', job.albumId)
    try {
      const photo = await sendWithRetries(() =>
        $fetch<RoomPhoto>(`/api/room/${room.id}/photos`, { method: 'POST', body: form }),
      )
      room.status = 'done'
      room.error = undefined
      room.photoId = photo.id
      // A repeat answers with the photo already there, caption and all.
      room.caption = photo.caption ?? caption
    } catch (error) {
      room.status = 'failed'
      room.error = apiErrorMessage(error, 'The upload failed. Try again.')
    }
  }

  async function run(job: Job) {
    const { item } = job
    item.status = 'uploading'
    item.error = undefined
    try {
      job.prepared ??= await preparing.run(() => prepareRoomPhoto(job.file))
      item.preview ??= await previewOf(job.prepared.thumb)
    } catch {
      item.status = 'failed'
      item.error = 'This browser cannot read that file as a picture.'
      item.canRetry = false
      jobs.delete(item.key)
      return
    }
    const { prepared } = job
    await Promise.all(
      item.rooms.filter((room) => room.status !== 'done').map((room) => send(job, room, prepared)),
    )
    const done = item.rooms.every((room) => room.status === 'done')
    item.status = done ? 'done' : 'failed'
    // A caption typed while the photo was on its way is saved now.
    await saveCaption(item.key)
    if (done) jobs.delete(item.key)
  }

  // Every photo of the batch starts at once and waits for a place.
  async function start(work: Job[]) {
    await Promise.all(work.map((job) => onTheWay.run(() => run(job))))
    await onUploaded()
  }

  function upload(files: File[], plan: RoomUploadPlan = {}) {
    const rooms = plan.rooms?.length ? plan.rooms : [{ id: family.id, name: family.name() }]
    const caption = plan.caption?.trim() ?? ''
    const batch = files.map((file): Job => ({
      file,
      albumId: plan.albumId ?? null,
      item: reactive<RoomUploadItem>({
        key: crypto.randomUUID(),
        name: file.name,
        status: 'waiting',
        rooms: rooms.map((room) => ({ id: room.id, name: room.name, status: 'waiting' })),
        canRetry: true,
        caption,
      }),
    }))
    for (const job of batch) jobs.set(job.item.key, job)
    // The photos already in stay, so their captions can still be written.
    items.value = [...items.value, ...batch.map((job) => job.item)]
    return start(batch)
  }

  /** Sends a failed photo again, to the rooms that do not have it yet. */
  function retry(key: string) {
    const job = jobs.get(key)
    if (!job || job.item.status !== 'failed') return
    job.item.status = 'waiting'
    for (const room of job.item.rooms) {
      if (room.status === 'failed') {
        room.status = 'waiting'
        room.error = undefined
      }
    }
    return start([job])
  }

  /** The caption as it is typed. It is saved by saveCaption. */
  function setCaption(key: string, caption: string) {
    const item = items.value.find((entry) => entry.key === key)
    if (item) item.caption = caption
  }

  /**
   * Saves the caption to every room that already has the photo. A room still
   * waiting takes it when the photo is sent.
   */
  async function saveCaption(key: string): Promise<void> {
    const item = items.value.find((entry) => entry.key === key)
    if (!item) return
    const caption = item.caption.trim()
    const behind = item.rooms.filter(
      (room) => room.status === 'done' && room.photoId && room.caption !== caption,
    )
    if (!behind.length) return
    item.captionState = 'saving'
    const results = await Promise.allSettled(
      behind.map(async (room) => {
        await $fetch(`/api/room/${room.id}/photos/${room.photoId}`, {
          method: 'PATCH',
          body: { caption: caption || null },
        })
        room.caption = caption
      }),
    )
    // Typed again while that was saving: the newer words win.
    if (item.caption.trim() !== caption) return saveCaption(key)
    item.captionState = results.every((result) => result.status === 'fulfilled')
      ? 'saved'
      : 'failed'
  }

  function clearFinished() {
    const captioned = items.value.some(
      (item) => item.status === 'done' && item.captionState === 'saved',
    )
    for (const item of items.value) {
      if (item.status === 'done' || item.status === 'failed') jobs.delete(item.key)
    }
    items.value = items.value.filter(
      (item) => item.status === 'waiting' || item.status === 'uploading',
    )
    // Captions saved after the batch ended are not in the grid yet.
    if (captioned) void onUploaded()
  }

  return { items, busy, upload, retry, setCaption, saveCaption, clearFinished }
}
