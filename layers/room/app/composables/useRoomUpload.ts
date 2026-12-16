// Uploads to a family room, one file at a time: a family batch is tens of
// photos, and a phone on a weak connection times out if they all go at once.
//
// A photo can go to several of the person's rooms. It is made smaller once and
// sent to each room's own address, so each room decides for itself (who is in
// it, what it can hold) and keeps its own copy. One room refusing does not
// stop the others, and trying again sends only to the rooms that did not take
// it: the upload's key goes with every request, and the server answers a
// repeat with the photo already there.

export interface RoomUploadRoom {
  id: string
  name: string
  status: 'waiting' | 'done' | 'failed'
  error?: string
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
}

export interface RoomUploadPlan {
  /** Where the photos go. Left out, the room the page is for. */
  rooms?: { id: string; name: string }[]
  /** An album of the page's own room. The other rooms get the photo in no album. */
  albumId?: string | null
  caption?: string
}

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
  let queue: Promise<unknown> = Promise.resolve()

  async function send(job: Job, room: RoomUploadRoom, prepared: Prepared) {
    const form = new FormData()
    form.append('file', prepared.full, 'photo.jpg')
    form.append('thumb', prepared.thumb, 'thumb.jpg')
    form.append('width', String(prepared.width))
    form.append('height', String(prepared.height))
    form.append('uploadId', job.item.key)
    if (job.caption) form.append('caption', job.caption)
    if (prepared.takenOn) form.append('takenOn', prepared.takenOn)
    if (job.albumId && room.id === family.id) form.append('albumId', job.albumId)
    try {
      await $fetch(`/api/room/${room.id}/photos`, { method: 'POST', body: form })
      room.status = 'done'
      room.error = undefined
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
      job.prepared ??= await prepareRoomPhoto(job.file)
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
    if (done) jobs.delete(item.key)
  }

  const enqueue = (work: Job[]) => {
    queue = queue.then(async () => {
      for (const job of work) await run(job)
      await onUploaded()
    })
    return queue
  }

  function upload(files: File[], plan: RoomUploadPlan = {}) {
    const rooms = plan.rooms?.length ? plan.rooms : [{ id: family.id, name: family.name() }]
    const batch = files.map((file): Job => {
      const item = reactive<RoomUploadItem>({
        key: crypto.randomUUID(),
        name: file.name,
        status: 'waiting',
        rooms: rooms.map((room) => ({ id: room.id, name: room.name, status: 'waiting' })),
        canRetry: true,
      })
      return { file, item, albumId: plan.albumId ?? null, caption: plan.caption?.trim() ?? '' }
    })
    for (const job of batch) jobs.set(job.item.key, job)
    items.value = [
      ...items.value.filter((item) => item.status !== 'done'),
      ...batch.map((job) => job.item),
    ]
    return enqueue(batch)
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
    return enqueue([job])
  }

  function clearFinished() {
    for (const item of items.value) {
      if (item.status === 'done' || item.status === 'failed') jobs.delete(item.key)
    }
    items.value = items.value.filter(
      (item) => item.status === 'waiting' || item.status === 'uploading',
    )
  }

  return { items, busy, upload, retry, clearFinished }
}
