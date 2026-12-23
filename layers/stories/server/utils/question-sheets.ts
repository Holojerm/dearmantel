// Puts each month's question at the end of the gazette, on a leaf of its own
// for everyone at that address whose stories the family keeps. Print asks for
// the leaves and says when one is really being printed: from then on the
// question is that month's, which is what the page at /tell goes by.

import { and, eq, inArray, notExists } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import type { GazetteSheet, GazetteSheetSource } from '#layers/print/server/utils/gazette-sheets'
import { roomFamily, roomMembers } from '#layers/room/server/utils/room-families'
import { postPeople } from '#layers/room/server/utils/room-post-people'
import type { ExtensionDb } from '#server/utils/extensions'

import type { StoryBookRow } from '../db/schema'
import { QUESTION_SHEET_CSS, questionSheetPages } from './question-sheet-html'
import { booksOf } from './story-books'
import { fillQueue, markPrinted, questionFor } from './story-queue'

const { storyAnswers, storyQuestions } = tables

/** The question's id, then what the leaf says about it, shortened. */
async function refOf(questionId: string, said: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(said))
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  const short = [...digest.slice(0, 8)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${questionId}.${short}`
}
const questionOf = (ref: string) => ref.slice(0, ref.lastIndexOf('.'))

async function sheetFor(
  db: ExtensionDb,
  book: StoryBookRow,
  issueId: string,
  site: string,
): Promise<GazetteSheet | null> {
  if (book.asking) await fillQueue(db, book)
  const question = await questionFor(db, book, issueId)
  // One they have since said "Not this one" to is not put in front of them again.
  if (!question || question.declinedAt || !book.code) return null
  const members = await roomMembers(db, book.familyId)
  const family = members[0] ? await roomFamily(db, members[0].id, book.familyId) : null
  if (!family) return null
  const content = {
    name: book.name,
    familyName: family.name,
    issueId,
    question: question.text,
    help: question.help,
    askedBy: members.find((one) => one.id === question.askedBy)?.name ?? null,
    code: book.code,
    site,
  }
  return {
    ref: await refOf(question.id, content),
    name: book.name,
    css: QUESTION_SHEET_CSS,
    pages: questionSheetPages(content),
  }
}

/** `site` is a function: the address is not known until the app runs. */
export const questionSheets = (site: () => string): GazetteSheetSource => ({
  async people(db, familyId) {
    const members = (await roomMembers(db, familyId)).map((one) => one.id)
    const here = new Set([...members, ...(await postPeople(db, familyId)).map((one) => one.id)])
    return (await booksOf(db, familyId))
      .filter((book) => book.asking && here.has(book.tellerId))
      .map((book) => book.tellerId)
  },
  async sheets(db, { familyId, issueId }, people) {
    const books = (await booksOf(db, familyId)).filter(
      (book) => book.asking && people.includes(book.tellerId),
    )
    const sheets: GazetteSheet[] = []
    for (const book of books) {
      const sheet = await sheetFor(db, book, issueId, site())
      if (sheet) sheets.push(sheet)
    }
    return sheets
  },
  async hold(db, issueId, refs) {
    const held: string[] = []
    for (const ref of refs) {
      const id = questionOf(ref)
      if (await markPrinted(db, id, issueId)) held.push(id)
      const [row] = await db.select().from(storyQuestions).where(eq(storyQuestions.id, id))
      if (row?.printedIn === issueId) continue
      // Somebody else's copy took the month with another question in between, so
      // this one is not printed, nor what was held for it. One that was already
      // that month's is on another copy, and stays.
      if (held.length) {
        await db
          .update(storyQuestions)
          .set({ printedIn: null })
          .where(inArray(storyQuestions.id, held))
      }
      return false
    }
    return true
  },
  async release(db, issueId, refs) {
    for (const ref of refs) {
      const id = questionOf(ref)
      await db
        .update(storyQuestions)
        .set({ printedIn: null })
        .where(
          and(
            eq(storyQuestions.id, id),
            eq(storyQuestions.printedIn, issueId),
            // Asked aloud and answered before the copy was stopped: it was asked.
            notExists(
              db
                .select({ id: storyAnswers.id })
                .from(storyAnswers)
                .where(eq(storyAnswers.questionId, id)),
            ),
          ),
        )
    }
  },
})
