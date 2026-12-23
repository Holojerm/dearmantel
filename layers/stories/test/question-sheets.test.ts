// The question at the end of a gazette: whose copy has one, that the paper and
// the page at /tell never say different things, and what stopping a copy does.

import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import { makeProof, type ProofDeps } from '#layers/print/server/utils/gazette-proof'
import {
  clearGazetteSheetsForTest,
  registerGazetteSheets,
} from '#layers/print/server/utils/gazette-sheets'
import { saveOwnAddress } from '#layers/print/server/utils/print-addresses'
import { postProof, refreshOrders, stopOrder } from '#layers/print/server/utils/print-orders'
import { PrintProviderError, type PrintProvider } from '#layers/print/server/utils/print-provider'
import type { RoomIssue } from '#layers/room/shared/utils/room-issue'

import { questionSheetPages } from '../server/utils/question-sheet-html'
import { questionSheets } from '../server/utils/question-sheets'
import { changeCode, setAsking } from '../server/utils/story-books'
import {
  markPrinted,
  questionFor,
  questionsOf,
  questionsPrinted,
  setDeclined,
  swapQuestion,
} from '../server/utils/story-queue'
import { ann, begin, bookOf, db, freshWorld, LEES, NOW, schema, world } from './story-world'

const ISSUE = '2027-03'
const home = {
  name: 'Rose Lee',
  line1: '1 Elm St',
  line2: null,
  city: 'Chicago',
  state: 'IL',
  zip: '60614',
}
const elsewhere = { ...home, name: 'Ann Lee', line1: '185 Berry St' }

let fails: PrintProviderError | null
let printed: string[]
const provider = {
  name: 'lob',
  mode: 'test',
  verifyAddress: async (address) => ({ status: 'deliverable', address }),
  createOrder: async () => {
    if (fails) throw fails
    return {
      id: 'ltr_1',
      status: 'printing',
      stoppableUntil: null,
      expectedOn: null,
      postedAt: null,
    }
  },
  getOrder: async () => {
    throw new Error('unused')
  },
  cancelOrder: async () => true,
} as PrintProvider
const files = new Map<string, Uint8Array>()
const store = {
  get: async (key: string) => files.get(key) ?? null,
  put: async (key: string, bytes: Uint8Array) => void files.set(key, bytes),
  remove: async (keys: string[]) => keys.forEach((key) => files.delete(key)),
}
const deps: ProofDeps = {
  store,
  render: async (html) => {
    printed.push(html)
    const pages = html.match(/<section class="page">/g)!.length
    return new TextEncoder().encode(`<</Type /Pages>>${'<</Type /Page>>'.repeat(pages)}`)
  },
  photoKey: async () => null,
  fonts: {},
  site: 'dearmantel.com',
}
const issue = {
  family: { id: LEES, name: 'The Lees', closed: false, organiser: true },
  id: ISSUE,
  kind: 'gazette',
  months: [{ id: ISSUE, total: 0, photos: [] }],
  places: [
    { name: 'Ann', stops: [{ city: 'Oslo', country: 'Norway', at: '2027-03-02T00:00:00Z' }] },
  ],
} as unknown as RoomIssue
const may = { limit: 12, recipients: ['ann', 'bob', 'mia', 'rose'] }

async function proof(recipientId = 'rose') {
  const request = {
    photoIds: [],
    leadId: null,
    recipientId,
    maxPages: 4 as const,
    edits: {},
    greeting: '',
    afterword: '',
  }
  const made = await makeProof(db, deps, 'ann', issue, request, may, NOW)
  if (made.status !== 'made') throw new Error(made.status)
  return made.proof
}
const post = (orderId: string) =>
  postProof(db, { provider, store, ...may }, 'ann', LEES, orderId, NOW)
const live = async (id: string) => saveOwnAddress(db, provider, id, home)
/** As if `by` had typed it for them. */
const typed = async (id: string, by: string) => {
  await live(id)
  await db
    .update(schema.printAddresses)
    .set({ typedBy: by })
    .where(eq(schema.printAddresses.userId, id))
}

beforeEach(async () => {
  await freshWorld()
  await db.delete(schema.printOrders)
  await db.delete(schema.printAddresses)
  fails = null
  printed = []
  files.clear()
  registerGazetteSheets(questionSheets(() => 'dearmantel.com'))
  await live('rose')
  await saveOwnAddress(db, provider, 'ann', elsewhere)
})

describe('whose copy has a question', () => {
  it('is theirs, on one more leaf, and nobody else’s', async () => {
    await saveOwnAddress(db, provider, 'bob', { ...home, line1: '9 Oak Ave' })
    const book = await bookOf()
    const without = await proof('bob')
    const rose = await proof()
    expect([without.pageCount, without.asks]).toEqual([2, []])
    expect([rose.pageCount, rose.asks]).toEqual([4, ['Rose']])
    expect(printed[0]).not.toContain(book.code)
    const question = (await questionFor(db, book, ISSUE))!
    expect(printed[1]).toContain(question.text.replace(/'/g, '&#39;'))
  })

  it('has a leaf for each of two people at one address the poster typed', async () => {
    await typed('mia', 'ann')
    await bookOf()
    await bookOf('mia')
    const { pageCount, asks } = await proof()
    expect(pageCount).toBe(6)
    // Two books begun in the same second come in either order.
    expect(asks.toSorted()).toEqual(['Mia', 'Rose'])
  })

  it('does not say who else lives there to somebody who does not know', async () => {
    // Rose lives here, by her own word. Ann adds a Gus at an address she guesses.
    const book = await bookOf()
    await db
      .insert(schema.roomPostPeople)
      .values({ id: 'gus', familyId: LEES, name: 'Gus', addedBy: 'ann' })
    may.recipients.push('gus')
    await typed('gus', 'ann')
    expect(await proof('gus')).toMatchObject({ pageCount: 2, asks: [] })
    await typed('gus', 'bob')
    expect((await proof('gus')).asks).toEqual([])
    expect(printed.join()).not.toContain(book.code)
    may.recipients.pop()
  })

  it('has none for someone who has left the family', async () => {
    await live('mia')
    await bookOf('mia')
    expect((await proof('mia')).asks).toEqual(['Mia'])
    world.members = world.members.filter((one) => one.id !== 'mia')
    expect((await proof('mia')).asks).toEqual([])
  })

  it('has none once they want no more questions, or with nothing registered', async () => {
    const book = await bookOf()
    await setAsking(db, book.id, false)
    expect((await proof()).asks).toEqual([])
    await setAsking(db, book.id, true)
    clearGazetteSheetsForTest()
    expect((await proof()).asks).toEqual([])
  })
})

describe('the paper and the page at /tell', () => {
  it('say the same: a question is that month’s once its copy is with the printer', async () => {
    const book = await bookOf()
    const { orderId } = await proof()
    expect(await questionsPrinted(db, book.id, ISSUE)).toEqual([])
    expect(await post(orderId)).toEqual({ status: 'posted' })
    const [asked] = await questionsPrinted(db, book.id, ISSUE)
    expect(printed[0]).toContain(asked!.text.replace(/'/g, '&#39;'))
    expect(await swapQuestion(db, book, asked!.id, 'ann', { text: 'Why?' })).toBe('printed')
  })

  it.each([
    [
      'another question',
      async (book: { id: string }) => {
        const first = (await questionsOf(db, book.id))[0]!
        await swapQuestion(db, (await db.select().from(schema.storyBooks))[0]!, first.id, 'ann', {
          text: 'Why?',
        })
      },
    ],
    ['another code', (book: { id: string }) => changeCode(db, book.id)],
    ['no more questions', (book: { id: string }) => setAsking(db, book.id, false)],
    ['another address', () => typed('mia', 'ann')],
  ])('are not posted apart: %s since the proof', async (_, change) => {
    const book = await bookOf()
    await bookOf('mia')
    const { orderId } = await proof()
    await change(book)
    expect(await post(orderId)).toEqual({ status: 'changed' })
    expect(await questionsPrinted(db, book.id, ISSUE)).toEqual([])
    const again = await proof()
    expect(await post(again.orderId)).toEqual({ status: 'posted' })
  })

  it('hold nothing for a copy that is not posted after all', async () => {
    await typed('mia', 'ann')
    const [roses, mias] = [await bookOf(), await bookOf('mia')]
    const source = questionSheets(() => 'dearmantel.com')
    const refs = (await source.sheets(db, { familyId: LEES, issueId: ISSUE }, ['rose', 'mia'])).map(
      (sheet) => sheet.ref,
    )
    // Mia's question of the month goes to print on a copy of somebody else's.
    const other = (await questionsOf(db, mias.id))[1]!
    await markPrinted(db, other.id, ISSUE)
    expect(await source.hold(db, ISSUE, refs)).toBe(false)
    expect(await questionsPrinted(db, roses.id, ISSUE)).toEqual([])
    expect((await questionsPrinted(db, mias.id, ISSUE)).map((one) => one.id)).toEqual([other.id])
    // And what was that month's already stays so.
    await markPrinted(db, (await questionsOf(db, roses.id))[0]!.id, ISSUE)
    expect(await source.hold(db, ISSUE, refs)).toBe(false)
    expect(await questionsPrinted(db, roses.id, ISSUE)).toHaveLength(1)
  })

  it('never ask again what they said no to', async () => {
    const book = await bookOf()
    await post((await proof()).orderId)
    const [asked] = await questionsPrinted(db, book.id, ISSUE)
    await setDeclined(db, book.id, asked!.id, true, NOW)
    await db.delete(schema.printOrders)
    expect((await proof()).asks).toEqual([])
  })
})

describe('a copy that is not printed', () => {
  const asked = async (id: string) => (await questionsPrinted(db, id, ISSUE)).length
  it('leaves its question to be asked next', async () => {
    const book = await bookOf()
    fails = new PrintProviderError('No.', 'refused', false)
    const { orderId } = await proof()
    expect(await post(orderId)).toEqual({ status: 'failed', retry: false })
    expect(await asked(book.id)).toBe(0)
    fails = null
    await post(orderId)
    expect(await asked(book.id)).toBe(1)
    expect(await stopOrder(db, provider, 'ann', LEES, orderId, NOW)).toBe('stopped')
    expect(await asked(book.id)).toBe(0)
  })

  it('gives it back when the printer says it was stopped there', async () => {
    const book = await bookOf()
    await post((await proof()).orderId)
    expect(await asked(book.id)).toBe(1)
    const stopped = {
      ...provider,
      getOrder: async () => ({
        id: 'ltr_1',
        status: 'stopped',
        stoppableUntil: null,
        expectedOn: null,
        postedAt: null,
      }),
    } as PrintProvider
    const later = new Date(NOW.getTime() + 2 * 60 * 60 * 1000)
    await refreshOrders(db, stopped, 'ann', LEES, ISSUE, later)
    expect(await asked(book.id)).toBe(0)
  })

  it('keeps it when the printer may have it, or when it has been answered', async () => {
    const book = await bookOf()
    fails = new PrintProviderError('No answer.', 'no_answer', true)
    const { orderId } = await proof()
    await post(orderId)
    expect(await asked(book.id)).toBe(1)
    fails = null
    expect(await post(orderId)).toEqual({ status: 'posted' })
    const answer = await begin(book, ann)
    const [question] = await questionsPrinted(db, book.id, ISSUE)
    await db
      .update(schema.storyAnswers)
      .set({ questionId: question!.id })
      .where(eq(schema.storyAnswers.id, answer.id))
    await stopOrder(db, provider, 'ann', LEES, orderId, NOW)
    expect(await asked(book.id)).toBe(1)
  })
})

describe('what is on it', () => {
  const pages = questionSheetPages({
    name: '<b>Rose</b>',
    familyName: 'Lee & Co',
    issueId: ISSUE,
    question: 'Who <i>said</i> so?',
    help: null,
    askedBy: 'Leo "L"',
    code: 'K7QM2XPD',
    site: 'dearmantel.com',
  }).join('')
  it('escapes every word a person wrote', () => {
    for (const raw of ['<b>', 'Lee & Co', '<i>said', '"L"']) expect(pages).not.toContain(raw)
  })
  it('says who hears it, how to stop, and that nobody wants money', () => {
    for (const said of [
      'not encrypted',
      'no more will come',
      'ask you for money',
      'K7QM 2XPD',
      'dearmantel.com/tell',
    ]) {
      expect(pages).toContain(said)
    }
  })
  it('never prints the code beside its #, where it would be typed into a search', () => {
    expect(pages).not.toContain('#K7QM2XPD')
  })
})
