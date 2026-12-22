// Whose book it is, who looks after it, what is asked and when, and the words.

import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  bookByCode,
  bookView,
  changeCode,
  findBook,
  lookAfterBook,
  setAsking,
  setBook,
  startBook,
} from '../server/utils/story-books'
import {
  askNext,
  fillQueue,
  markPrinted,
  questionFor,
  questionsOf,
  questionsPrinted,
  setDeclined,
  swapQuestion,
} from '../server/utils/story-queue'
import { answerViews } from '../server/utils/story-shelf'
import { findAnswer, takeAway } from '../server/utils/story-answers'
import { hear, NOTHING_HEARD, whisper } from '../server/utils/story-transcriber'
import {
  checkWords,
  nextSentences,
  wordsOf,
  writeHeard,
  writeWords,
} from '../server/utils/story-words'
import { CAREFUL, FIRST_TWELVE, LIBRARY } from '../shared/utils/questions'
import { newStoryCode, printStoryCode, readStoryCode } from '../shared/utils/story-code'
import {
  ann,
  bookOf,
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

const { storyBooks } = schema
const again = async (id: string) => (await findBook(db, LEES, id))!

beforeEach(freshWorld)

describe('the printed code', () => {
  it('reads back however it is typed, and mixes up no two letters', () => {
    for (let n = 0; n < 200; n++) {
      const code = newStoryCode()
      expect(code).toMatch(/^[2-9A-HJKMNP-TV-Z]{8}$/)
      expect(readStoryCode(printStoryCode(code))).toBe(code)
      expect(readStoryCode(` ${code.toLowerCase().slice(0, 4)}-${code.slice(4)} `)).toBe(code)
    }
    for (const wrong of ['', 'K7QM2XP', 'K7QM2XPDD', 'K7QM2XP0', 'K7QM 2XP!']) {
      expect(readStoryCode(wrong), wrong).toBeNull()
    }
  })

  it('stops when it is changed, and when no more questions are asked', async () => {
    const book = await bookOf()
    const old = book.code!
    const code = await changeCode(db, book.id)
    expect(await bookByCode(db, old)).toBeNull()
    expect((await bookByCode(db, code))!.id).toBe(book.id)
    await setAsking(db, book.id, false)
    expect(await bookByCode(db, code)).toBeNull()
    expect((await again(book.id)).code).toBeNull()
    await setAsking(db, book.id, true)
    const next = (await again(book.id)).code
    expect(next).toMatch(/^.{8}$/)
    // Said twice, the code on the page stays good.
    await setAsking(db, book.id, true)
    expect((await again(book.id)).code).toBe(next)
  })
})

describe('starting a book', () => {
  it('is for someone in the family, once', async () => {
    await bookOf()
    const input = { name: 'Rose', care: CAREFUL }
    expect(await startBook(db, LEES, 'bob', { ...input, teller: 'nobody' })).toEqual({
      status: 'not-in-family',
    })
    expect(await startBook(db, LEES, 'ann', { ...input, teller: 'rose' })).toEqual({
      status: 'has-one',
    })
    expect(await startBook(db, LEES, 'bob', { ...input, teller: 'mia' })).toMatchObject({
      status: 'started',
    })
  })

  it('shows the code and what not to ask only to whoever looks after it', async () => {
    const book = await bookOf()
    expect(await bookView(db, book, 'ann')).toMatchObject({ lookAfter: true, care: CAREFUL })
    const bobs = await bookView(db, book, 'bob')
    expect(bobs).toMatchObject({ lookAfter: false, lookedAfterBy: 'Ann', code: null, care: null })
    expect(JSON.stringify(bobs)).not.toContain(book.code)
  })

  it('is taken on by another member only once nobody looks after it', async () => {
    const book = await bookOf()
    expect(await lookAfterBook(db, book, 'bob')).toBe(false)
    world.members = world.members.filter((one) => one.id !== 'ann')
    expect(await bookView(db, book, 'ann')).toMatchObject({ code: null, care: null })
    expect(await lookAfterBook(db, book, 'bob')).toBe(true)
    // Mia had the page open too, and was second.
    expect(await lookAfterBook(db, book, 'mia')).toBe(false)
    expect((await again(book.id)).caretakerId).toBe('bob')
  })
})

describe('the questions', () => {
  const queue = async (book: Awaited<ReturnType<typeof bookOf>>) =>
    (await questionsOf(db, book.id)).map((row) => row.libraryId)

  it('are filled a year ahead, in the order they are asked', async () => {
    const book = await bookOf()
    await fillQueue(db, book)
    await fillQueue(db, book)
    expect(await queue(book)).toEqual([...FIRST_TWELVE])
  })

  it('that no longer suit go, except ones somebody wrote or that were printed', async () => {
    const book = await bookOf()
    await fillQueue(db, book)
    const rows = await questionsOf(db, book.id)
    await swapQuestion(db, book, rows[3]!.id, 'bob', { text: 'Where is the good scissors?' })
    await markPrinted(db, rows[0]!.id, '2027-03')
    await setBook(db, book.id, { care: { ...CAREFUL, gentleOnly: true } })
    await fillQueue(db, await again(book.id))
    const now = await questionsOf(db, book.id)
    expect(now.find((row) => row.printedIn)!.id).toBe(rows[0]!.id)
    expect(now.some((row) => row.askedBy === 'bob')).toBe(true)
    const ours = now.filter((row) => row.libraryId && !row.printedIn)
    expect(ours.every((row) => LIBRARY.find((one) => one.id === row.libraryId)!.gentle)).toBe(true)
    expect(now.filter((row) => !row.printedIn)).toHaveLength(12)
  })

  it('go one to a month, the same however often the month is printed', async () => {
    const book = await bookOf()
    await fillQueue(db, book)
    const march = (await questionFor(db, book, '2027-03'))!
    await markPrinted(db, march.id, '2027-03')
    expect((await questionFor(db, book, '2027-03'))!.id).toBe(march.id)
    const april = (await questionFor(db, book, '2027-04'))!
    expect(april.id).not.toBe(march.id)
    // Two people posting March at once.
    await markPrinted(db, april.id, '2027-03')
    expect((await questionsOf(db, book.id)).filter((row) => row.printedIn)).toHaveLength(1)
  })

  it('stop when no more are asked, and a printed month keeps its own', async () => {
    const book = await bookOf()
    await fillQueue(db, book)
    const march = (await questionFor(db, book, '2027-03'))!
    await markPrinted(db, march.id, '2027-03')
    await setAsking(db, book.id, false)
    const stopped = await again(book.id)
    expect(await questionFor(db, stopped, '2027-04')).toBeNull()
    expect((await questionFor(db, stopped, '2027-03'))!.id).toBe(march.id)
  })

  it('cannot be changed once printed, repeated, or taken from what is left alone', async () => {
    const book = await bookOf()
    await fillQueue(db, book)
    const [first, second] = await questionsOf(db, book.id)
    await markPrinted(db, first!.id, '2027-03')
    const swap = (id: string, libraryId: string) => swapQuestion(db, book, id, 'bob', { libraryId })
    const fine = LIBRARY.find((one) => !one.touches && !FIRST_TWELVE.includes(one.id as never))!
    const touchy = LIBRARY.find((one) => one.touches)!
    expect(await swap(first!.id, fine.id)).toBe('printed')
    expect(await swap(second!.id, FIRST_TWELVE[5])).toBe('already')
    expect(await swap(second!.id, touchy.id)).toBe('not-for-them')
    expect(await swap(second!.id, fine.id)).toBe('done')
    expect((await questionsOf(db, book.id))[1]).toMatchObject({ text: fine.ask, askedBy: null })
  })

  it('can be moved to next', async () => {
    const book = await bookOf()
    await fillQueue(db, book)
    const rows = await questionsOf(db, book.id)
    await askNext(db, book, rows[7]!.id)
    expect((await questionFor(db, book, '2027-03'))!.id).toBe(rows[7]!.id)
  })

  it('turned down are passed over, and can be asked after all', async () => {
    const book = await bookOf()
    await fillQueue(db, book)
    const [first] = await questionsOf(db, book.id)
    // From the printed page only what was printed can be turned down.
    expect(await setDeclined(db, book.id, first!.id, true, NOW, true)).toBe(false)
    await setDeclined(db, book.id, first!.id, true, NOW)
    expect((await questionFor(db, book, '2027-03'))!.id).not.toBe(first!.id)
    await setDeclined(db, book.id, first!.id, false, NOW)
    expect((await questionFor(db, book, '2027-03'))!.id).toBe(first!.id)
  })

  it('on the page at /tell are the one on the paper, or the last two', async () => {
    const book = await bookOf()
    await fillQueue(db, book)
    const rows = await questionsOf(db, book.id)
    for (const [at, month] of ['2027-01', '2027-02', '2027-03'].entries()) {
      await markPrinted(db, rows[at]!.id, month)
    }
    const shown = async (issue: string | null) =>
      (await questionsPrinted(db, book.id, issue)).map((row) => row.printedIn)
    expect(await shown('2027-01')).toEqual(['2027-01'])
    expect(await shown(null)).toEqual(['2027-03', '2027-02'])
    expect(await shown('2031-01')).toEqual(['2027-03', '2027-02'])
  })
})

describe('the words', () => {
  const line = (text: string) => ({ text, at: null })
  const save = async (
    id: string,
    base: number,
    texts: string[],
    who = { userId: 'bob', teller: false },
    checked = true,
  ) => {
    const [answer] = await db
      .select()
      .from(schema.storyAnswers)
      .where(eq(schema.storyAnswers.id, id))
    return writeWords(db, answer!, who, { base, sentences: texts.map(line), checked }, NOW)
  }

  it('keep every version, the machine’s included, and never write over one', async () => {
    const answer = await told(await bookOf())
    expect(await writeHeard(db, answer, [line('He had a red cart.')], NOW)).toBe(true)
    expect(await save(answer.id, 1, ['He had a red car.'])).toEqual({ status: 'saved', version: 2 })
    expect(await writeHeard(db, answer, [line('Again.')], NOW)).toBe(false)
    const versions = await wordsOf(db, answer.id)
    expect(versions.map((one) => [one.source, one.sentences[0]!.text])).toEqual([
      ['person', 'He had a red car.'],
      ['machine', 'He had a red cart.'],
    ])
  })

  it('refuse someone who was looking at an older version', async () => {
    const answer = await told(await bookOf())
    await save(answer.id, 0, ['One.'])
    expect(await save(answer.id, 0, ['Two.'])).toEqual({ status: 'changed-since' })
    expect(await checkWords(db, answer, 0, 'bob', NOW)).toBe('changed-since')
  })

  it('are nobody’s to stand behind until somebody says so', async () => {
    const book = await bookOf()
    const answer = await told(book)
    await writeHeard(db, answer, [line('He had a red cart.')], NOW)
    const shown = async () => (await answerViews(db, book, { userId: 'bob' }))[0]!.words
    expect((await shown())!.checkedBy).toBeNull()
    expect(await checkWords(db, answer, 1, 'bob', NOW)).toBe('checked')
    expect((await shown())!.checkedBy).toBe('Bob')
    // Changing them again needs somebody to say it again.
    await save(answer.id, 1, ['He had a red car.'], undefined, false)
    expect((await shown())!.checkedBy).toBeNull()
  })

  it('put right by the person themself are changed by nobody else', () => {
    const heard = [line('We had a dog.'), line('He was called Lee.')]
    const hers = nextSentences(heard, [line('We had a dog.'), line('He was called Leaf.')], true)!
    expect(hers).toEqual([line('We had a dog.'), { ...line('He was called Leaf.'), hers: true }])
    expect(
      nextSentences(hers, [line('We had two dogs.'), line('He was called Lee.')], false),
    ).toBeNull()
    expect(nextSentences(hers, [line('We had two dogs.')], false)).toBeNull()
    expect(
      nextSentences(hers, [line('Two dogs.'), line('Um.'), line('He was called Leaf.')], false),
    ).toEqual([line('Two dogs.'), line('Um.'), { ...line('He was called Leaf.'), hers: true }])
    // Nor can a page claim that a sentence is theirs.
    const claimed = [{ text: 'Mine.', at: null, hers: true as const }]
    expect(nextSentences([], claimed, false)).toEqual([line('Mine.')])
  })
})

describe('what a machine hears', () => {
  const part = (over = {}) =>
    ({ id: 'p', storageKey: 'k', heard: true, ...over }) as Parameters<typeof hear>[1][number]

  it('is put down word for word, with where it is and where they paused', async () => {
    world.files.set('k', new Uint8Array([1]))
    const sentences = await hear(store, [part(), part()], async () => [
      { text: 'Well um.', seconds: 0.2, until: 2 },
      { text: 'We walked.', seconds: 2.1, until: 3 },
      { text: 'Two miles.', seconds: 9, until: 10 },
    ])
    expect(sentences.slice(0, 4)).toEqual([
      { text: 'Well um.', at: { part: 0, seconds: 0.2 }, para: true },
      { text: 'We walked.', at: { part: 0, seconds: 2.1 } },
      { text: 'Two miles.', at: { part: 0, seconds: 9 }, para: true },
      { text: 'Well um.', at: { part: 1, seconds: 0.2 }, para: true },
    ])
  })

  it('is never asked about silence', async () => {
    world.files.set('k', new Uint8Array([1]))
    let asked = 0
    const sentences = await hear(store, [part({ heard: false })], async () => {
      asked += 1
      return []
    })
    expect([asked, sentences.map((one) => one.text)]).toEqual([0, [NOTHING_HEARD]])
  })

  it('is not believed where it doubts that anyone spoke', async () => {
    const calls: RequestInit[] = []
    const machine = whisper({ account: 'acc', token: 'tok' }, () => 'QUJD', (async (
      url: string,
      init: RequestInit,
    ) => {
      calls.push(init)
      expect(url).toBe(
        'https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/openai/whisper-large-v3-turbo',
      )
      return Response.json({
        result: {
          segments: [
            { start: 0, end: 2, text: ' We walked. ', no_speech_prob: 0.01 },
            { start: 5, end: 9, text: ' Thanks for watching!', no_speech_prob: 0.93 },
          ],
        },
      })
    }) as unknown as typeof fetch)
    expect((await machine(new Uint8Array([1]))).map((one) => one.text)).toEqual([
      'We walked.',
      NOTHING_HEARD,
    ])
    expect(JSON.parse(String(calls[0]!.body))).toEqual({
      audio: 'QUJD',
      task: 'transcribe',
      vad_filter: true,
    })
  })
})

describe('what the family sees', () => {
  it('names who took one away, and not that the person took one back', async () => {
    const book = await bookOf()
    const one = await told(book)
    const two = await told(book, tablet)
    await takeAway(db, store, one, ann, NOW)
    await takeAway(db, store, two, tablet, NOW)
    const views = await answerViews(db, book, { userId: 'bob' })
    expect(views).toHaveLength(1)
    expect(views[0]).toMatchObject({ id: one.id, away: { by: 'Ann' }, parts: [], words: null })
    expect(views[0]!.away!.until).toBe('2027-04-13T18:00:00.000Z')
  })

  it('shows none that is still being told', async () => {
    const book = await bookOf()
    const answer = await told(book)
    await db
      .update(schema.storyAnswers)
      .set({ state: 'open' })
      .where(eq(schema.storyAnswers.id, answer.id))
    expect(await answerViews(db, book, { userId: 'ann' })).toEqual([])
    expect(await findAnswer(db, 'another-book', answer.id)).toBeNull()
  })

  it('says only that somebody recorded it once that account is gone', async () => {
    const book = await bookOf()
    await told(book)
    world.members = world.members.filter((one) => one.id !== 'ann')
    expect((await answerViews(db, book, { userId: 'bob' }))[0]).toMatchObject({
      how: 'with',
      by: null,
    })
    expect(await db.select().from(storyBooks)).toHaveLength(1)
  })
})
