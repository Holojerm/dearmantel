// Uploads to a family room, one file at a time: a family batch is tens of
// photos, and a phone on a weak connection times out if they all go at once.
//
// A photo can go to several of the person's rooms. It is made smaller once and
// sent to each room's own address, so each room decides for itself (who is in
// it, what it can hold) and keeps its own copy. One room refusing does not
// stop the others, and trying again sends only to the rooms that did not take
// it: the upload's key goes with every request, and the server answers a
// repeat with the photo already there.
//
// Quick upload (the flag in layers/room/shared/utils/quick-upload.ts) changes
// three things. Photos go a few at a time (UPLOAD_AT_ONCE), made smaller one
// after another so a phone holds only a few full-size pictures in memory. A
// photo the connection or the server dropped is sent again on its own before
// it is shown as failed. And each photo has its own caption box, with its
// small copy beside it, while it goes up: a caption typed before the photo is
// sent goes with it, and one typed after is saved to every room that has it.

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
  /** Quick upload: the small copy, shown beside the caption box. */
  preview?: string
  /** The caption as typed. Only quick upload lets it change after choosing. */
  caption: string
  /** Quick upload: what became of the last caption saved after the photo went up. */
  captionState?: 'saving' | 'saved' | 'failed'
}

export interface RoomUploadPlan {
  /** Where the photos go. Left out, the room the page is for. */
  rooms?: { id: string; name: string }[]
  /** An album of the page's own room. The other rooms get the photo in no album. */
  albumId?: string | null
  caption?: string
}

export interface RoomUploadOptions {
  /** Whether quick upload is on for this person. Read each time photos are chosen. */
  quick?: () => boolean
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
  caption: string
  prepared?: Prepared
  quick: boolean
}

export function useRoomUpload(
  family: { id: string; name: () => string },
  onUploaded: () => unknown,
  options: RoomUploadOptions = {},
) {
  const items = ref<RoomUploadItem[]>([])
  const busy = computed(() =>
    items.value.some((item) => item.status === 'waiting' || item.status === 'uploading'),
  )
  // Files stay here, outside what the page watches, until every room has them.
  const jobs = new Map<string, Job>()
  let queue: Promise<unknown> = Promise.resolve()
  // Quick upload: the photos on their way at once, and the one being made smaller.
  const onTheWay = createGate(UPLOAD_AT_ONCE)
  const preparing = createGate(1)

  async function send(job: Job, room: RoomUploadRoom, prepared: Prepared) {
    // Quick upload sends the caption as it is now, so one typed while the
    // photo waited goes with it.
    const caption = job.quick ? job.item.caption.trim() : job.caption
    const form = new FormData()
    form.append('file', prepared.full, 'photo.jpg')
    form.append('thumb', prepared.thumb, 'thumb.jpg')
    form.append('width', String(prepared.width))
    form.append('height', String(prepared.height))
    form.append('uploadId', job.item.key)
    if (caption) form.append('caption', caption)
    if (prepared.takenOn) form.append('takenOn', prepared.takenOn)
    if (job.albumId && room.id === family.id) form.append('albumId', job.albumId)
    const post = () =>
      $fetch<RoomPhoto>(`/api/room/${room.id}/photos`, { method: 'POST', body: form })
    try {
      const photo = await (job.quick ? sendWithRetries(post) : post())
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
      if (job.quick) {
        job.prepared ??= await preparing.run(() => prepareRoomPhoto(job.file))
        item.preview ??= await previewOf(job.prepared.thumb)
      } else {
        job.prepared ??= await prepareRoomPhoto(job.file)
      }
    } catch {
      item.status = 'failed'
      item.error = 'This browser cannot read that file as a picture.'
      item.canRetry = false
      jobs.delete(item.key)
      return
    }
    for (const room of item.rooms) {
      if (room.status !== 'done') await send(job, room, job.prepared)
    }
    const done = item.rooms.every((room) => room.status === 'done')
    item.status = done ? 'done' : 'failed'
    // A caption typed while the photo was on its way is saved now.
    if (job.quick) await saveCaption(item.key)
    if (done) jobs.delete(item.key)
  }

  const enqueue = (work: Job[]) => {
    queue = queue.then(async () => {
      for (const job of work) await run(job)
      await onUploaded()
    })
    return queue
  }

  // Quick upload: every photo of the batch starts at once and waits for a place.
  async function sendQuickly(work: Job[]) {
    await Promise.all(work.map((job) => onTheWay.run(() => run(job))))
    await onUploaded()
  }

  function upload(files: File[], plan: RoomUploadPlan = {}) {
    const quick = options.quick?.() ?? false
    const rooms = plan.rooms?.length ? plan.rooms : [{ id: family.id, name: family.name() }]
    const caption = plan.caption?.trim() ?? ''
    const batch = files.map((file): Job => {
      const item = reactive<RoomUploadItem>({
        key: crypto.randomUUID(),
        name: file.name,
        status: 'waiting',
        rooms: rooms.map((room) => ({ id: room.id, name: room.name, status: 'waiting' })),
        canRetry: true,
        caption,
      })
      return { file, item, albumId: plan.albumId ?? null, caption, quick }
    })
    for (const job of batch) jobs.set(job.item.key, job)
    // Quick upload keeps the photos already in, so their captions can still be written.
    items.value = [
      ...items.value.filter((item) => quick || item.status !== 'done'),
      ...batch.map((job) => job.item),
    ]
    return quick ? sendQuickly(batch) : enqueue(batch)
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
    return job.quick ? sendQuickly([job]) : enqueue([job])
  }

  /** Quick upload: the caption as it is typed. It is saved by saveCaption. */
  function setCaption(key: string, caption: string) {
    const item = items.value.find((entry) => entry.key === key)
    if (item) item.caption = caption
  }

  /**
   * Quick upload: saves the caption to every room that already has the photo.
   * A room still waiting takes it when the photo is sent.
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
