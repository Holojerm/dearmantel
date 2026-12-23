// What happens to someone's stories when an account goes, when they join, and
// what a book is put together from.

import type { BatchItem } from 'drizzle-orm/batch'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  answerJoin,
  clearPostPersonMoversForTest,
} from '#layers/print/server/utils/post-person-joins'
import {
  clearPostPeopleNeedsForTest,
  purgePostPeople,
} from '#layers/room/server/utils/room-post-people'
import {
  clearExtensionsForTest,
  getAccountContributors,
  getPurgeContributors,
} from '#server/utils/extensions'

import { addPage, findAnswer, takeAway } from '../server/utils/story-answers'
import { setBook } from '../server/utils/story-books'
import {
  dropEditions,
  EDITION_DAYS,
  gatherBook,
  inOrder,
  keepEdition,
  latestEdition,
  paragraphsOf,
  purgeEditions,
} from '../server/utils/story-editions'
import {
  registerStoryExtensions,
  type AccountExportStories,
} from '../server/utils/story-extensions'
import { fillQueue } from '../server/utils/story-queue'
import { answerViews } from '../server/utils/story-shelf'
import { checkWords, writeHeard, writeWords } from '../server/utils/story-words'
import {
  after,
  ann,
  begin,
  bookOf,
  DAY,
  db,
  freshWorld,
  LEES,
  NOW,
  schema,
  store,
  tablet,
  told,
  world,
} from './story-world'

const line = (text: string, para?: true) => ({ text, at: null, ...(para ? { para } : {}) })
const contributor = () => getAccountContributors().find((one) => one.key === 'stories')!
async function deleteAccount(userId: string) {
  await contributor().beforeDeletion?.(db, userId)
  const statements = contributor().deletionStatements?.(db, userId) ?? []
  await db.batch(statements as unknown as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])
}
const purge = (key: string, now = NOW) =>
  getPurgeContributors()
    .find((one) => one.key === key)!
    .run(db, { now: now.getTime() })

beforeEach(async () => {
  await freshWorld()
  clearExtensionsForTest()
  clearPostPeopleNeedsForTest()
  clearPostPersonMoversForTest()
  registerStoryExtensions(store)
})

describe('deleting an account', () => {
  it('takes everything they told as themself, with every file', async () => {
    const mias = await bookOf('mia')
    await fillQueue(db, mias)
    const answer = await told(mias, { as: 'teller', userId: 'mia' }, 2)
    await writeWords(
      db,
      answer,
      { userId: 'mia', teller: true },
      {
        base: 0,
        sentences: [line('Yes.')],
        checked: true,
      },
      NOW,
    )
    expect(await contributor().countForDeletion!(db, 'mia')).toBe(1)
    await deleteAccount('mia')
    expect(world.files.size).toBe(0)
    for (const table of [
      schema.storyBooks,
      schema.storyQuestions,
      schema.storyAnswers,
      schema.storyParts,
      schema.storyWords,
    ]) {
      expect(await db.select().from(table)).toEqual([])
    }
  })

  it('leaves what they recorded of someone else, without their name', async () => {
    const book = await bookOf()
    const answer = await told(book, ann)
    await writeWords(
      db,
      answer,
      { userId: 'ann', teller: false },
      {
        base: 0,
        sentences: [line('Yes.')],
        checked: true,
      },
      NOW,
    )
    expect(await contributor().countForDeletion!(db, 'ann')).toBe(0)
    await deleteAccount('ann')
    world.members = world.members.filter((one) => one.id !== 'ann')
    expect(world.files.size).toBe(1)
    expect(await findAnswer(db, book.id, answer.id)).toMatchObject({
      state: 'given',
      how: 'with',
      recordedBy: null,
    })
    const [view] = await answerViews(db, book, { userId: 'bob' })
    // Somebody checked the words, though we no longer say who.
    expect(view!.words).toMatchObject({ by: null, checkedBy: '' })
    expect((await db.select().from(schema.storyBooks))[0]!.caretakerId).toBeNull()
    expect(JSON.stringify(await db.select().from(schema.storyWords))).not.toContain('ann')
  })

  it('is caught up with by the nightly sweep when older code did it', async () => {
    const answer = await told(await bookOf('mia'), ann)
    await told(await bookOf())
    await db
      .update(schema.users)
      .set({ email: 'deleted-1@deleted.invalid' })
      .where(eq(schema.users.id, 'mia'))
    await purge('storyBooksOfNobody')
    const left = await db.select().from(schema.storyAnswers)
    expect(left).toHaveLength(1)
    expect(left[0]!.id).not.toBe(answer.id)
    expect(world.files.size).toBe(1)
  })
})

describe('a copy of their own data', () => {
  it('has their answers, every version of the words, and what was not asked', async () => {
    const book = await bookOf('mia')
    const answer = await told(book, { as: 'teller', userId: 'mia' })
    await writeHeard(db, answer, [line('A red cart.')], NOW)
    await writeWords(
      db,
      answer,
      { userId: 'bob', teller: false },
      {
        base: 1,
        sentences: [line('A red car.')],
        checked: true,
      },
      NOW,
    )
    await setBook(db, book.id, { care: { open: [], without: ['children'], gentleOnly: true } })
    const [mine] = (await contributor().exportSection!(db, 'mia')) as AccountExportStories[]
    expect(mine).toMatchObject({
      familyId: LEES,
      notAskedAbout: { without: ['children'], gentleOnly: true },
      answers: [{ words: [{ text: 'A red cart.' }, { text: 'A red car.' }] }],
    })
    expect(await contributor().exportSection!(db, 'ann')).toEqual([])
  })
})

describe('someone who only gets post', () => {
  it('is kept for as long as their stories are, whoever pays', async () => {
    await purgePostPeople(db, { now: after(400 * DAY).getTime() })
    expect(await db.select().from(schema.roomPostPeople)).toEqual([])
    await freshWorld()
    await bookOf()
    await purgePostPeople(db, { now: after(400 * DAY).getTime() })
    expect(await db.select().from(schema.roomPostPeople)).toHaveLength(1)
  })

  it('takes their stories with them when they join the family', async () => {
    const book = await bookOf()
    await db.update(schema.roomPostPeople).set({ joinedAs: 'mia' })
    expect(await answerJoin(db, LEES, 'mia', 'rose', true, NOW)).toBe('joined')
    const [now] = await db.select().from(schema.storyBooks)
    expect(now).toMatchObject({ id: book.id, tellerId: 'mia', name: 'Rose' })
  })

  it('keeps them apart from a book they already have as a member', async () => {
    await bookOf()
    await bookOf('mia')
    await db.update(schema.roomPostPeople).set({ joinedAs: 'mia' })
    expect(await answerJoin(db, LEES, 'mia', 'rose', true, NOW)).toBe('joined')
    const tellers = (await db.select().from(schema.storyBooks)).map((one) => one.tellerId)
    expect(tellers.sort()).toEqual(['mia', 'rose'])
  })
})

describe('what goes in the printed book', () => {
  const photo = (id: string, familyId = LEES) => {
    const storageKey = `room/${id}`
    world.files.set(storageKey, new Uint8Array([9]))
    return db.insert(schema.roomPhotos).values({
      id,
      familyId,
      uploadedBy: 'ann',
      storageKey,
      thumbKey: 't',
      sizeBytes: 1,
      width: 30,
      height: 20,
      caption: 'The boat',
    })
  }
  const words = async (id: string, bookId: string, checked: boolean) => {
    const answer = (await findAnswer(db, bookId, id))!
    await writeHeard(db, answer, [line('Well.'), line('We walked.'), line('Um.', true)], NOW)
    if (checked) await checkWords(db, answer, 1, 'bob', NOW)
  }

  it('is only what somebody has checked, or a page they wrote', async () => {
    const book = await bookOf()
    const unchecked = await told(book)
    const checked = await told(book)
    await words(unchecked.id, book.id, false)
    await words(checked.id, book.id, true)
    const page = await begin(book, ann, 'page')
    await addPage(db, store, page, { bytes: new Uint8Array([1]), width: 3, height: 4 }, NOW)
    const gathered = await gatherBook(db, store, book)
    if (gathered.status !== 'ready') throw new Error(gathered.status)
    expect(gathered.answers.sort()).toEqual([checked.id, page.id].sort())
    const spoken = gathered.chapters.find((one) => one.kind === 'voice')!
    expect(spoken).toMatchObject({ paragraphs: ['Well. We walked.', 'Um.'], with: 'Ann' })
    const written = gathered.chapters.find((one) => one.kind === 'page')!
    expect(written).toMatchObject({ page: { width: 3, height: 4 }, paragraphs: [], with: null })
  })

  it('has nothing in it that was taken away, by anyone, or left out', async () => {
    const book = await bookOf()
    const [mine, theirs, out] = [await told(book), await told(book, tablet), await told(book)]
    for (const one of [mine, theirs, out]) await words(one.id, book.id, true)
    await takeAway(db, store, mine, ann, NOW)
    await takeAway(db, store, theirs, tablet, NOW)
    await setBook(db, book.id, {
      plan: { order: [], leftOut: [out.id], photos: {}, frontispiece: null },
    })
    const [now] = await db.select().from(schema.storyBooks)
    expect(await gatherBook(db, store, now!)).toEqual({ status: 'nothing' })
  })

  it('takes photographs from this family’s room, and from no other', async () => {
    const book = await bookOf()
    const answer = await told(book)
    await words(answer.id, book.id, true)
    await photo('ours')
    await photo('not-ours', 'another-family')
    await setBook(db, book.id, {
      plan: {
        order: [],
        leftOut: [],
        photos: { [answer.id]: ['not-ours', 'ours', 'gone'] },
        frontispiece: 'not-ours',
      },
    })
    const [now] = await db.select().from(schema.storyBooks)
    const gathered = await gatherBook(db, store, now!)
    if (gathered.status !== 'ready') throw new Error(gathered.status)
    expect(gathered.frontispiece).toBeNull()
    expect(gathered.chapters[0]!.photos.map((one) => one.caption)).toEqual(['The boat'])
  })

  it('goes in the order they chose, then by the day', () => {
    const plan = { order: ['c', 'a'], leftOut: [], photos: {}, frontispiece: null }
    const on = (id: string, toldOn: string) => ({ id, toldOn })
    const all = [on('a', '3'), on('b', '2'), on('c', '4'), on('d', '1')]
    expect(inOrder(all, plan).map((one) => one.id)).toEqual(['c', 'a', 'd', 'b'])
    expect(paragraphsOf([line('A.'), line('B.'), line('C.', true)])).toEqual(['A. B.', 'C.'])
  })

  it('is kept a week, one at a time', async () => {
    const book = await bookOf()
    const files = {
      inside: new Uint8Array([1]),
      cover: new Uint8Array([2]),
      pages: 24,
      problems: [],
    }
    await keepEdition(db, store, book, files, [], 'ann', NOW)
    const second = await keepEdition(db, store, book, files, [], 'ann', after(DAY))
    expect(world.files.size).toBe(2)
    expect((await latestEdition(db, book.id))!.id).toBe(second!.id)
    await purgeEditions(db, store, after((EDITION_DAYS + 0.5) * DAY))
    expect(await latestEdition(db, book.id)).not.toBeNull()
    await purgeEditions(db, store, after((EDITION_DAYS + 1.5) * DAY))
    expect([await latestEdition(db, book.id), world.files.size]).toEqual([null, 0])
    await keepEdition(db, store, book, files, [], 'ann', NOW)
    await dropEditions(db, store, book)
    expect(world.files.size).toBe(0)
  })
})
