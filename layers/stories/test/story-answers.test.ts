// Telling something: nothing said is lost, nobody hears it before it is given,
// and whoever told it can take it back.

import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  addPiece,
  closePart,
  findAnswer,
  giveAnswer,
  giveTyped,
  isTheirs,
  partsOf,
  purgeAnswers,
  putBack,
  startAnswer,
  startPart,
  takeAway,
  toldOnDevice,
  unfinished,
} from '../server/utils/story-answers'
import {
  STORY_ANSWER_BYTES_MAX,
  STORY_AWAY_DAYS,
  STORY_CODE_ANSWERS_A_DAY,
  STORY_DEVICE_DAYS,
  STORY_OPEN_DAYS,
} from '../shared/utils/story-types'
import {
  after,
  ann,
  begin,
  bob,
  bookOf,
  DAY,
  db,
  freshWorld,
  NOW,
  schema,
  store,
  stranger,
  tablet,
  told,
  world,
} from './story-world'

const { storyAnswers, storyParts } = schema
/** A third of a second of sound for each. */
const bytes = (...values: number[]) =>
  Uint8Array.from(values.flatMap((value) => Array.from({ length: 2_000 }, () => value)))
const state = async (id: string) =>
  (await db.select().from(storyAnswers).where(eq(storyAnswers.id, id)))[0]?.state ?? null

beforeEach(freshWorld)

describe('recording', () => {
  const recording = async () => {
    const answer = await begin(await bookOf(), tablet)
    const started = await startPart(db, answer, { position: 0, type: 'audio/mp4' })
    if (started.status !== 'ready') throw new Error('part')
    return { answer, part: started.part.id }
  }

  it('joins the pieces of a part, in order, into one file, and leaves none behind', async () => {
    const { answer, part } = await recording()
    await addPiece(db, store, answer, part, 0, bytes(1, 2))
    await addPiece(db, store, answer, part, 1, bytes(3))
    expect(await closePart(db, store, answer, part, { seconds: 14, heard: true })).toBe('closed')
    const [row] = await partsOf(db, answer.id)
    expect(row).toMatchObject({ seconds: 14, bytes: 6_000, pieces: 2 })
    expect([...world.files]).toEqual([[row!.storageKey, bytes(1, 2, 3)]])
    expect(row!.storageKey).toMatch(/\.mp4$/)
  })

  it('takes a piece twice once, and asks for the one it is missing', async () => {
    const { answer, part } = await recording()
    const send = (index: number) => addPiece(db, store, answer, part, index, bytes(index))
    expect(await send(0)).toEqual({ status: 'kept' })
    expect(await send(0)).toEqual({ status: 'kept' })
    expect(await send(2)).toEqual({ status: 'wait', next: 1 })
    expect(await send(1)).toEqual({ status: 'kept' })
    expect((await partsOf(db, answer.id))[0]).toMatchObject({ pieces: 2, bytes: 4_000 })
  })

  it('goes on in another part after the phone gave up, and the same part twice is one', async () => {
    const { answer, part } = await recording()
    await addPiece(db, store, answer, part, 0, bytes(1))
    const again = await startPart(db, answer, { position: 0, type: 'audio/mp4' })
    expect(again).toMatchObject({ status: 'ready', part: { id: part, pieces: 1 } })
    await closePart(db, store, answer, part, { seconds: 10, heard: true })
    await startPart(db, answer, { position: 1, type: 'audio/mp4' })
    expect(await partsOf(db, answer.id)).toHaveLength(2)
  })

  it('drops a part in which nothing arrived', async () => {
    const { answer, part } = await recording()
    await closePart(db, store, answer, part, { seconds: 0, heard: false })
    expect(await partsOf(db, answer.id)).toEqual([])
    expect(await giveAnswer(db, answer, NOW)).toBe('nothing')
  })

  it('drops a part that is the head of a file and no sound', async () => {
    const { answer, part } = await recording()
    await addPiece(db, store, answer, part, 0, new Uint8Array(667))
    expect(await closePart(db, store, answer, part, { seconds: 5, heard: true })).toBe('empty')
    expect([await partsOf(db, answer.id), world.files.size]).toEqual([[], 0])
  })

  it('does not believe a device about how long it was', async () => {
    const { answer, part } = await recording()
    await addPiece(db, store, answer, part, 0, bytes(1))
    await closePart(db, store, answer, part, { seconds: 2400, heard: true })
    expect((await partsOf(db, answer.id))[0]!.seconds).toBe(10)
  })

  it('stops at what one answer can hold', async () => {
    const { answer, part } = await recording()
    await db.update(storyParts).set({ bytes: STORY_ANSWER_BYTES_MAX })
    expect(await addPiece(db, store, answer, part, 0, bytes(1))).toEqual({ status: 'too-much' })
  })

  it('never joins around a hole', async () => {
    const { answer, part } = await recording()
    await addPiece(db, store, answer, part, 0, bytes(1))
    world.files.clear()
    await expect(closePart(db, store, answer, part, { seconds: 9, heard: true })).rejects.toThrow(
      'story_piece_missing',
    )
  })
})

describe('giving it to the family', () => {
  it('waits until all of it has arrived', async () => {
    const answer = await begin(await bookOf(), tablet)
    await startPart(db, answer, { position: 0, type: 'audio/webm' })
    expect(await giveAnswer(db, answer, NOW)).toBe('not-finished')
    expect(await state(answer.id)).toBe('open')
  })

  it('adds the parts up, once', async () => {
    const answer = await told(await bookOf(), ann, 3)
    expect(answer).toMatchObject({ state: 'given', seconds: 36, how: 'with', recordedBy: 'ann' })
    expect(await giveAnswer(db, answer, NOW)).toBe('given')
  })

  it('cannot be added to afterwards', async () => {
    const answer = await told(await bookOf())
    expect(await startPart(db, answer, { position: 5, type: 'audio/webm' })).toEqual({
      status: 'not-open',
    })
  })

  it('keeps what was typed with the code as it was typed, for somebody to say that it is theirs', async () => {
    const book = await bookOf()
    const answer = await begin(book, tablet, 'typed')
    await giveTyped(db, answer, 'It was  the red one.\n\n i think', tablet, NOW)
    const [words] = await db.select().from(schema.storyWords)
    expect(words).toMatchObject({ byTeller: true, byUser: null, source: 'person', checkedAt: null })
    expect(words!.sentences).toEqual([
      { text: 'It was  the red one.', at: null, para: true },
      { text: 'i think', at: null, para: true },
    ])
  })

  it('is theirs, and right, when they typed it signed in', async () => {
    const mia = { as: 'teller', userId: 'mia' } as const
    await giveTyped(db, await begin(await bookOf('mia'), mia, 'typed'), 'Red.', mia, NOW)
    const [words] = await db.select().from(schema.storyWords)
    expect(words).toMatchObject({ byTeller: true, checkedAt: NOW, checkedBy: 'mia' })
    expect(words!.sentences[0]!.hers).toBe(true)
  })

  it('says who it was typed by when that was somebody else', async () => {
    const answer = await begin(await bookOf(), ann, 'typed')
    expect(answer).toMatchObject({ how: 'added', recordedBy: 'ann' })
    await giveTyped(db, answer, 'Red.', ann, NOW)
    const [words] = await db.select().from(schema.storyWords)
    expect(words).toMatchObject({ byTeller: false, byUser: 'ann' })
    expect(words!.sentences[0]!.hers).toBeUndefined()
  })
})

describe('whose it is', () => {
  it('is known on the device it was told on, for a while, and on no other', async () => {
    const book = await bookOf()
    const answer = await told(book, tablet)
    expect(answer.deviceKey).not.toContain('aaaa')
    expect(await isTheirs(answer, tablet, NOW)).toBe(true)
    expect(await isTheirs(answer, stranger, NOW)).toBe(false)
    expect(await isTheirs(answer, tablet, after((STORY_DEVICE_DAYS + 1) * DAY))).toBe(false)
    expect(await toldOnDevice(db, 'a'.repeat(43), NOW)).toHaveLength(1)
    expect(await toldOnDevice(db, 'b'.repeat(43), NOW)).toEqual([])
  })

  it('offers what was not finished only to whoever was telling it', async () => {
    const book = await bookOf()
    await begin(book, tablet)
    await begin(book, ann)
    expect(await unfinished(db, book.id, tablet, NOW)).toHaveLength(1)
    expect(await unfinished(db, book.id, stranger, NOW)).toEqual([])
    expect((await unfinished(db, book.id, ann, NOW))[0]!.recordedBy).toBe('ann')
    expect(await unfinished(db, book.id, bob, NOW)).toEqual([])
  })
})

describe('taking it away', () => {
  it('deletes at once what nobody has heard, and only for whoever was telling it', async () => {
    const answer = await begin(await bookOf(), tablet)
    const part = await startPart(db, answer, { position: 0, type: 'audio/webm' })
    if (part.status === 'ready') await addPiece(db, store, answer, part.part.id, 0, bytes(1))
    expect(await takeAway(db, store, answer, stranger, NOW)).toBe('not-theirs')
    expect(await takeAway(db, store, answer, ann, NOW)).toBe('not-theirs')
    expect(world.files.size).toBe(1)
    expect(await takeAway(db, store, answer, tablet, NOW)).toBe('away')
    expect(await state(answer.id)).toBeNull()
    expect(world.files.size).toBe(0)
  })

  it('is open to anyone in the family, and any of them can put it back', async () => {
    const book = await bookOf()
    const answer = await told(book, ann)
    expect(await takeAway(db, store, answer, bob, NOW)).toBe('away')
    const away = (await findAnswer(db, book.id, answer.id))!
    expect(away).toMatchObject({ state: 'away', awayBy: 'bob', awayByTeller: false })
    expect(world.files.size).toBe(1)
    expect(await putBack(db, away, ann, NOW)).toBe('back')
    expect(await state(answer.id)).toBe('given')
  })

  it('by the person themself cannot be undone by the family', async () => {
    const book = await bookOf()
    const answer = await told(book, tablet)
    expect(await takeAway(db, store, answer, stranger, NOW)).toBe('not-theirs')
    await takeAway(db, store, answer, tablet, NOW)
    const away = (await findAnswer(db, book.id, answer.id))!
    expect(away).toMatchObject({ awayByTeller: true, awayBy: null })
    expect(await putBack(db, away, ann, NOW)).toBe('not-theirs')
    expect(await putBack(db, away, stranger, NOW)).toBe('not-theirs')
    expect(await putBack(db, away, tablet, NOW)).toBe('back')
  })

  it('by the person after a member had: then it is theirs to put back', async () => {
    const book = await bookOf('mia')
    const mia = { as: 'teller', userId: 'mia' } as const
    const answer = await told(book, ann)
    await takeAway(db, store, answer, ann, NOW)
    await takeAway(db, store, (await findAnswer(db, book.id, answer.id))!, mia, NOW)
    const away = (await findAnswer(db, book.id, answer.id))!
    expect(await putBack(db, away, ann, NOW)).toBe('not-theirs')
    // And a member taking away what she took back does not make it theirs again.
    await takeAway(db, store, away, ann, NOW)
    expect(await findAnswer(db, book.id, answer.id)).toMatchObject({ awayByTeller: true })
  })
})

describe('what the nightly sweep deletes', () => {
  it('is what was never given, after a week', async () => {
    const answer = await begin(await bookOf(), tablet)
    await purgeAnswers(db, store, after((STORY_OPEN_DAYS - 1) * DAY))
    expect(await state(answer.id)).toBe('open')
    await purgeAnswers(db, store, after((STORY_OPEN_DAYS + 1) * DAY))
    expect(await state(answer.id)).toBeNull()
  })

  it('is what was taken away, after thirty days, with its files', async () => {
    const answer = await told(await bookOf())
    await takeAway(db, store, answer, ann, NOW)
    await purgeAnswers(db, store, after((STORY_AWAY_DAYS - 1) * DAY))
    expect(world.files.size).toBe(1)
    await purgeAnswers(db, store, after((STORY_AWAY_DAYS + 1) * DAY))
    expect(world.files.size).toBe(0)
    expect(await db.select().from(storyParts)).toEqual([])
  })

  it('is never what the family has, however old', async () => {
    const answer = await told(await bookOf())
    await purgeAnswers(db, store, after(20 * 365 * DAY))
    expect(await state(answer.id)).toBe('given')
  })
})

describe('what one printed code can do', () => {
  const begun = async (book: Awaited<ReturnType<typeof bookOf>>, who = tablet, now = NOW) =>
    (await startAnswer(db, book, who, { questionId: null, kind: 'voice', toldOn: 'x' }, now)).status

  it('is so much in a day, on however many devices, and the family is not held to it', async () => {
    const book = await bookOf()
    for (let n = 0; n < STORY_CODE_ANSWERS_A_DAY; n++) await begun(book)
    expect(await begun(book, stranger)).toBe('enough-today')
    expect(await begun(book, ann)).toBe('started')
    expect(await begun(book, tablet, after(DAY + 1000))).toBe('started')
  })

  it('is so many minutes in a day, by what arrived', async () => {
    const book = await bookOf()
    const answer = await begin(book, tablet)
    await startPart(db, answer, { position: 0, type: 'audio/webm' })
    await db.update(storyParts).set({ pieces: 1_080 })
    expect(await begun(book, stranger)).toBe('enough-today')
  })

  it('cannot answer another book’s question', async () => {
    const book = await bookOf()
    const input = { questionId: crypto.randomUUID(), kind: 'voice', toldOn: 'x' } as const
    expect(await startAnswer(db, book, tablet, input, NOW)).toEqual({ status: 'no-question' })
  })
})
