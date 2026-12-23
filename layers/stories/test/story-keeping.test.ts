// What a review of stories found could go wrong, each kept from coming back:
// words that stayed in a book after they were taken back, a printed code that
// went on working, a limit that could be walked round, files nobody named, and
// a person deleted with the member who had added them.

import type { BatchItem } from 'drizzle-orm/batch'
import { env } from 'cloudflare:test'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  clearPostPersonMoversForTest,
  joinQuestions,
  removePostPerson,
} from '#layers/print/server/utils/post-person-joins'
import {
  clearPostPeopleNeedsForTest,
  postPeopleOfDeleted,
  purgePostPeople,
} from '#layers/room/server/utils/room-post-people'
import { clearExtensionsForTest } from '#server/utils/extensions'

import {
  addPiece,
  codeStands,
  deleteAnswer,
  findAnswer,
  putBack,
  startAnswer,
  startPart,
  takeAway,
  toldByMe,
  toldOnDevice,
} from '../server/utils/story-answers'
import {
  bookView,
  changeCode,
  findBook,
  lookAfterBook,
  setAsking,
} from '../server/utils/story-books'
import { dropEditions, keepEdition, latestEdition, planOf } from '../server/utils/story-editions'
import {
  deleteBook,
  purgeLeftBooks,
  registerStoryExtensions,
} from '../server/utils/story-extensions'
import { bucketFiles, openStoryFile, removeFilesUnder } from '../server/utils/story-files'
import { fillQueue } from '../server/utils/story-queue'
import { answerViews } from '../server/utils/story-shelf'
import { writeWords } from '../server/utils/story-words'
import {
  STORY_DEVICE_DAYS,
  STORY_FAMILY_SECONDS_A_DAY,
  STORY_NOBODY_DAYS,
  STORY_PIECE_SECONDS,
  STORY_WORDS_MAX,
  storySentencesSchema,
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
  LEES,
  NOW,
  schema,
  store,
  stranger,
  tablet,
  told,
  world,
} from './story-world'

const { storyAnswers, storyBooks, storyParts, storyQuestions, storyWords } = schema
const FILES = { inside: new Uint8Array([1]), cover: new Uint8Array([2]), pages: 24, problems: [] }
const all = (statements: unknown[]) =>
  db.batch(statements as unknown as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])
const names = async () => (await db.select().from(schema.roomPostPeople)).map((one) => one.name)

beforeEach(async () => {
  await freshWorld()
  await db.delete(schema.roomGazetteHouseholds)
  clearExtensionsForTest()
  clearPostPeopleNeedsForTest()
  clearPostPersonMoversForTest()
  registerStoryExtensions(store)
})

describe('a book of pages', () => {
  it('is not kept when an answer in it was taken back while it was being made', async () => {
    const book = await bookOf()
    const [one, two] = [await told(book, tablet), await told(book)]
    await takeAway(db, store, one, tablet, NOW)
    const before = world.files.size
    expect(await keepEdition(db, store, book, FILES, [one.id, two.id], 'ann', NOW)).toBeNull()
    expect(world.files.size).toBe(before)
    expect(await latestEdition(db, book.id)).toBeNull()
    expect(await keepEdition(db, store, book, FILES, [two.id], 'ann', NOW)).not.toBeNull()
  })

  it('leaves no file behind, one that was never finished included', async () => {
    const book = await bookOf()
    const answer = await told(book)
    world.files.set(`stories/${LEES}/${book.id}/book-half/inside.pdf`, new Uint8Array([1]))
    await dropEditions(db, store, book)
    expect(world.files.size).toBe(1)
    world.files.set(`stories/${LEES}/${book.id}/${answer.id}/lost.webm`, new Uint8Array([1]))
    await deleteAnswer(db, store, answer)
    expect(world.files.size).toBe(0)
    world.files.set(`stories/${LEES}/${book.id}/other`, new Uint8Array([1]))
    world.files.set(`stories/${LEES}/another-book/kept`, new Uint8Array([1]))
    await deleteBook(db, store, book)
    expect([...world.files.keys()]).toEqual([`stories/${LEES}/another-book/kept`])
  })

  it('has a plan that does not say an answer was taken back', () => {
    const plan = { order: ['a', 'b'], leftOut: ['c'], photos: { a: ['x'], c: ['y'] } }
    expect(planOf({ ...plan, frontispiece: 'z' }, new Set(['a']))).toEqual({
      order: ['a'],
      leftOut: [],
      photos: { a: ['x'] },
      frontispiece: 'z',
    })
  })
})

describe('after the code has changed', () => {
  it('nothing more is told with the old one, or once the questions have stopped', async () => {
    const book = await bookOf()
    const answer = await begin(book, tablet)
    expect(codeStands(answer, book)).toBe(true)
    await changeCode(db, book.id)
    expect(codeStands(answer, (await findBook(db, LEES, book.id))!)).toBe(false)
    await setAsking(db, book.id, false)
    expect(codeStands(answer, (await findBook(db, LEES, book.id))!)).toBe(false)
    // What the family records does not go by the code.
    expect(codeStands(await begin(book, ann), { code: null })).toBe(true)
  })

  it('the person still finds what they told, and takes it back', async () => {
    const book = await bookOf()
    const answer = await told(book, tablet)
    await setAsking(db, book.id, false)
    const [found] = await toldOnDevice(db, tablet.as === 'device' ? tablet.key : '', NOW)
    expect(found!.answer.id).toBe(answer.id)
    expect(await takeAway(db, store, found!.answer, tablet, NOW)).toBe('away')
  })

  it('and has thirty days from then to change their mind', async () => {
    const book = await bookOf()
    const answer = await told(book, tablet)
    const late = after((STORY_DEVICE_DAYS - 1) * DAY)
    await takeAway(db, store, answer, tablet, late)
    const away = (await findAnswer(db, book.id, answer.id))!
    const later = after((STORY_DEVICE_DAYS + 20) * DAY)
    expect(await toldOnDevice(db, 'a'.repeat(43), later)).toHaveLength(1)
    expect(await putBack(db, away, tablet, later)).toBe('back')
  })

  it('a device cannot put back what the family took away', async () => {
    const book = await bookOf()
    const answer = await told(book, tablet)
    await takeAway(db, store, answer, bob, NOW)
    const away = (await findAnswer(db, book.id, answer.id))!
    expect(await putBack(db, away, tablet, NOW)).toBe('not-theirs')
  })
})

it('what someone told as themself is listed for them after they leave the family', async () => {
  const mia = { as: 'teller', userId: 'mia' } as const
  const answer = await told(await bookOf('mia'), mia)
  await told(await bookOf())
  world.members = world.members.filter((one) => one.id !== 'mia')
  expect((await toldByMe(db, 'mia')).map((one) => one.answer.id)).toEqual([answer.id])
  expect(await toldByMe(db, 'ann')).toEqual([])
  expect(await takeAway(db, store, answer, mia, NOW)).toBe('away')
})

describe('a day’s recording', () => {
  const pieces = async (answerId: string, seconds: number) => {
    await db
      .update(storyParts)
      .set({ pieces: Math.ceil(seconds / STORY_PIECE_SECONDS) })
      .where(eq(storyParts.answerId, answerId))
  }
  const input = { questionId: null, kind: 'voice', toldOn: '2027-03-14' } as const

  it('is counted at every piece, over all that was begun with the code', async () => {
    const book = await bookOf()
    const [one, two] = [await begin(book, tablet), await begin(book, stranger)]
    await startPart(db, one, { position: 0, type: 'audio/webm' })
    const part = await startPart(db, two, { position: 0, type: 'audio/webm' })
    if (part.status !== 'ready') throw new Error(part.status)
    await pieces(one.id, 90 * 60)
    await pieces(two.id, 0)
    const sound = new Uint8Array(2_000).fill(1)
    expect((await addPiece(db, store, two, part.part.id, 0, sound)).status).toBe('too-much')
    expect(world.files.size).toBe(0)
  })

  it('has an end for the family too, apart from what the code recorded', async () => {
    const book = await bookOf()
    const byCode = await begin(book, tablet)
    await startPart(db, byCode, { position: 0, type: 'audio/webm' })
    await pieces(byCode.id, STORY_FAMILY_SECONDS_A_DAY)
    const mine = await startAnswer(db, book, ann, input, NOW)
    if (mine.status !== 'started') throw new Error(mine.status)
    await startPart(db, mine.answer, { position: 0, type: 'audio/webm' })
    await pieces(mine.answer.id, STORY_FAMILY_SECONDS_A_DAY)
    expect((await startAnswer(db, book, bob, input, NOW)).status).toBe('enough-today')
  })
})

describe('a family that nobody is in any more', () => {
  it('has its stories deleted after thirty days, and not if somebody comes back', async () => {
    const book = await bookOf()
    await told(book)
    const members = world.members
    const look = (days: number) => purgeLeftBooks(db, store, after(days * DAY))
    await look(1)
    world.members = []
    await look(2)
    await look(STORY_NOBODY_DAYS)
    world.members = members
    await look(STORY_NOBODY_DAYS + 1)
    world.members = []
    // Counted from the start again.
    await look(STORY_NOBODY_DAYS + 2)
    await look(2 * STORY_NOBODY_DAYS)
    expect(await db.select().from(storyAnswers)).toHaveLength(1)
    expect(await look(2 * STORY_NOBODY_DAYS + 3)).toMatchObject({ count: 1 })
    expect(await db.select().from(storyBooks)).toEqual([])
    expect(world.files.size).toBe(0)
  })

  it('is asked about in turn, and one with people in it is only noted', async () => {
    await bookOf()
    await db.update(storyBooks).set({ lookedAt: NOW })
    expect(await purgeLeftBooks(db, store, after(1000))).toEqual({ count: 0, truncated: false })
    await purgeLeftBooks(db, store, after(DAY))
    const [book] = await db.select().from(storyBooks)
    expect(book).toMatchObject({ lookedAt: after(DAY), nobodySince: null })
  })
})

describe('someone with no account whose stories are kept', () => {
  it('stays when the member who added them deletes their account', async () => {
    await bookOf()
    await db
      .insert(schema.roomPostPeople)
      .values({ id: 'gus', familyId: LEES, name: 'Gus', addedBy: 'ann' })
    await all(postPeopleOfDeleted(db, 'ann'))
    expect(await names()).toEqual(['Rose'])
    await purgePostPeople(db, { now: after(400 * DAY).getTime() })
    expect(await names()).toEqual(['Rose'])
  })

  it('stays by name when they are taken off the post, and their address goes', async () => {
    const book = await bookOf()
    await removePostPerson(db, store, 'rose')
    expect(await names()).toEqual(['Rose'])
    await deleteBook(db, store, book)
    await removePostPerson(db, store, 'rose')
    expect(await names()).toEqual([])
  })

  it('is told that a yes hands over their stories, and the family sees to whom', async () => {
    const book = await bookOf()
    await db.update(schema.roomPostPeople).set({ joinedAs: 'mia' })
    const [asked] = await joinQuestions(db, LEES, 'mia')
    expect(asked!.also.join()).toContain('the stories')
    expect((await bookView(db, book, 'bob')).memberName).toBeNull()
    await db.update(storyBooks).set({ tellerId: 'mia' })
    const [now] = await db.select().from(storyBooks)
    expect((await bookView(db, now!, 'bob')).memberName).toBe('Mia')
  })
})

it('two members taking on the same book at once: the first has it', async () => {
  const started = await bookOf()
  await db.update(storyBooks).set({ caretakerId: null })
  const book = { ...started, caretakerId: null }
  expect(await lookAfterBook(db, book, 'bob')).toBe(true)
  expect(await lookAfterBook(db, book, 'mia')).toBe(false)
})

it('two members opening the questions at once: each question is there once', async () => {
  const book = await bookOf()
  await Promise.all([fillQueue(db, book), fillQueue(db, book)])
  const ids = (await db.select().from(storyQuestions)).map((one) => one.libraryId)
  expect(new Set(ids).size).toBe(ids.length)
})

describe('the words', () => {
  it('are read as they are now and as they first were, however often they changed', async () => {
    const book = await bookOf()
    const answer = await told(book)
    const sentences = (text: string) => [{ text, at: null }]
    for (const [base, text] of ['one', 'two', 'three'].entries()) {
      await writeWords(
        db,
        answer,
        { userId: 'ann', teller: false },
        { base, sentences: sentences(text), checked: false },
        NOW,
      )
    }
    const [view] = await answerViews(db, book, { userId: 'bob' })
    expect(view!.words).toMatchObject({ version: 3, byCode: false })
    expect(await db.select().from(storyWords)).toHaveLength(3)
  })

  it('have an end', () => {
    const line = { text: 'x'.repeat(1_000), at: null }
    const lines = (n: number) => Array.from({ length: n }, () => line)
    expect(storySentencesSchema.safeParse(lines(STORY_WORDS_MAX / 1_000)).success).toBe(true)
    expect(storySentencesSchema.safeParse(lines(STORY_WORDS_MAX / 1_000 + 1)).success).toBe(false)
  })
})

describe('a file in storage', () => {
  const key = 'stories/f/b/a/part.webm'
  const files = bucketFiles(env.BLOB)
  const read = async (range: string) => {
    const file = (await openStoryFile(files, key, range))!
    return [file.status, file.headers, file.body && (await new Response(file.body).text())]
  }

  it('is answered a part at a time, or whole', async () => {
    await env.BLOB.put(key, '0123456789')
    expect(await read('bytes=2-4')).toEqual([
      206,
      { 'Content-Length': '3', 'Content-Range': 'bytes 2-4/10' },
      '234',
    ])
    expect(await read('bytes=-2')).toMatchObject([206, {}, '89'])
    expect(await read('')).toEqual([200, { 'Content-Length': '10' }, '0123456789'])
    expect(await read('bytes=99-')).toEqual([416, { 'Content-Range': 'bytes */10' }, null])
    expect(await openStoryFile(files, 'stories/nothing', '')).toBeNull()
  })

  it('goes with everything under the same name, and nothing beside it', async () => {
    const kept = ['stories/f/b/a', 'stories/f/b/ab/1']
    const names = ['stories/f/b/a/1', 'stories/f/b/a/2', 'stories/f/b/a/3', ...kept]
    for (const name of names) await env.BLOB.put(name, 'x')
    await env.BLOB.delete(key)
    let asked = 0
    await removeFilesUnder(
      {
        list: async ({ prefix }) => {
          asked += 1
          const { objects } = await env.BLOB.list({ prefix, limit: 2 })
          return { blobs: objects.map((one) => ({ pathname: one.key })) }
        },
        del: (keys) => env.BLOB.delete(keys),
      },
      'stories/f/b/a/',
    )
    expect(asked).toBe(3)
    const left = (await env.BLOB.list({ prefix: 'stories/f/' })).objects.map((one) => one.key)
    expect(left.sort()).toEqual(kept)
  })
})
