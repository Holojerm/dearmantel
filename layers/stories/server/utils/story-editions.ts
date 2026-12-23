// The printed book, put together from what the family chose: which answers, in
// what order, with which of the room's photographs. Its words are the ones on
// each answer and are changed only there. An answer goes in when it is a page
// they wrote, or when somebody has listened and said that these are the words.
//
// The two files of a book are kept EDITION_DAYS, to be read, and go sooner if
// any answer is taken away: no copy of it outlives that.

import { and, count, desc, eq, inArray, lt, sql } from 'drizzle-orm'
import * as tables from '@nuxthub/db/schema'

import { PRINT_PHOTO_BYTES_MAX } from '#layers/print/server/utils/gazette-proof'
import { toBase64 } from '#layers/print/server/utils/pdf-renderer'
import type { ExtensionDb } from '#server/utils/extensions'

import type { BookChapter, BookFiles, BookPicture } from '../../shared/utils/book-types'
import type { StoryBookPlan, StorySentence } from '../../shared/utils/story-types'
import type { StoryAnswerRow, StoryBookRow, StoryEditionRow } from '../db/schema'
import type { StoryStore } from './story-answers'
import { answerViews, givenAnswers } from './story-shelf'

const { roomPhotos, storyAnswers, storyEditions } = tables

export const EDITION_DAYS = 7
const DAY = 24 * 60 * 60 * 1000

export const EMPTY_PLAN: StoryBookPlan = { order: [], leftOut: [], photos: {}, frontispiece: null }

/** The plan as the family may see it: only what is about these answers. */
export const planOf = (plan: StoryBookPlan, answers: Set<string>): StoryBookPlan => ({
  order: plan.order.filter((id) => answers.has(id)),
  leftOut: plan.leftOut.filter((id) => answers.has(id)),
  photos: Object.fromEntries(Object.entries(plan.photos).filter(([id]) => answers.has(id))),
  frontispiece: plan.frontispiece,
})

/** Answers in the order they are printed: as the family put them, then the rest by their day. */
export function inOrder<T extends { id: string; toldOn: string }>(
  answers: T[],
  plan: StoryBookPlan,
): T[] {
  const place = new Map(plan.order.map((id, index) => [id, index]))
  return [...answers].sort(
    (a, b) =>
      (place.get(a.id) ?? plan.order.length) - (place.get(b.id) ?? plan.order.length) ||
      a.toldOn.localeCompare(b.toldOn) ||
      a.id.localeCompare(b.id),
  )
}

/** Their sentences as they are printed: joined as they were said, parted where they parted them. */
export function paragraphsOf(sentences: StorySentence[]): string[] {
  const paragraphs: string[] = []
  for (const { text, para } of sentences) {
    if (para || !paragraphs.length) paragraphs.push(text)
    else paragraphs[paragraphs.length - 1] += ` ${text}`
  }
  return paragraphs
}

export type GatherResult =
  | {
      status: 'ready'
      chapters: BookChapter[]
      frontispiece: BookPicture | null
      answers: string[]
    }
  | { status: 'nothing' | 'too-large' }

/** Everything the book's pages are made from, read from storage once. */
export async function gatherBook(
  db: ExtensionDb,
  store: Pick<StoryStore, 'get'>,
  book: StoryBookRow,
): Promise<GatherResult> {
  const plan = book.plan ?? EMPTY_PLAN
  // As anyone in the family sees them: what the person took back is not among them.
  const views = (await answerViews(db, book, { userId: '' })).filter(
    (view) => !view.away && !plan.leftOut.includes(view.id),
  )
  const rows = new Map((await givenAnswers(db, book.id)).map((row) => [row.id, row]))
  const wanted = [...new Set([...Object.values(plan.photos).flat(), plan.frontispiece ?? ''])]
  const photos = new Map<string, typeof roomPhotos.$inferSelect>()
  for (let at = 0; at < wanted.length; at += 50) {
    const found = await db
      .select()
      .from(roomPhotos)
      .where(
        and(
          eq(roomPhotos.familyId, book.familyId),
          inArray(roomPhotos.id, wanted.slice(at, at + 50)),
        ),
      )
    for (const photo of found) photos.set(photo.id, photo)
  }

  let bytesUsed = 0
  const picture = async (
    key: string,
    width: number,
    height: number,
    caption: string | null,
  ): Promise<BookPicture | null> => {
    const bytes = await store.get(key)
    // Deleted between choosing it and now: the book goes without.
    if (!bytes) return null
    bytesUsed += bytes.length
    return { src: `data:image/jpeg;base64,${toBase64(bytes)}`, width, height, caption }
  }
  const fromRoom = async (id: string | null | undefined) => {
    const photo = id ? photos.get(id) : undefined
    return photo ? picture(photo.storageKey, photo.width, photo.height, photo.caption) : null
  }

  const chapters: BookChapter[] = []
  const answers: string[] = []
  for (const view of inOrder(views, plan)) {
    const row = rows.get(view.id)
    const words = view.words?.checkedBy != null ? view.words.sentences : null
    if (!row || (!words && view.kind !== 'page')) continue
    const page = await pageOf(row, picture)
    if (!words && !page) continue
    const shown = await Promise.all((plan.photos[view.id] ?? []).map(fromRoom))
    if (bytesUsed > PRINT_PHOTO_BYTES_MAX) return { status: 'too-large' }
    chapters.push({
      question: view.question,
      askedBy: view.askedBy,
      toldOn: view.toldOn,
      kind: view.kind,
      seconds: view.kind === 'voice' ? row.seconds : null,
      with: view.how === 'with' ? view.by : null,
      paragraphs: words ? paragraphsOf(words) : [],
      page,
      photos: shown.filter((one) => one !== null),
    })
    answers.push(view.id)
  }
  if (!chapters.length) return { status: 'nothing' }
  const frontispiece = await fromRoom(plan.frontispiece)
  if (bytesUsed > PRINT_PHOTO_BYTES_MAX) return { status: 'too-large' }
  return { status: 'ready', chapters, frontispiece, answers }
}

const pageOf = async (
  row: StoryAnswerRow,
  picture: (key: string, w: number, h: number, caption: null) => Promise<BookPicture | null>,
) =>
  row.pageKey && row.pageWidth && row.pageHeight
    ? picture(row.pageKey, row.pageWidth, row.pageHeight, null)
    : null

export async function latestEdition(
  db: ExtensionDb,
  bookId: string,
): Promise<StoryEditionRow | null> {
  const [row] = await db
    .select()
    .from(storyEditions)
    .where(eq(storyEditions.bookId, bookId))
    .orderBy(desc(storyEditions.createdAt), desc(storyEditions.id))
    .limit(1)
  return row ?? null
}

/**
 * Keeps the two files. Making a book again replaces the one before. Null, and
 * nothing kept, when any answer in it was taken away while it was being made.
 */
export async function keepEdition(
  db: ExtensionDb,
  store: StoryStore,
  book: StoryBookRow,
  files: BookFiles,
  answers: string[],
  madeBy: string,
  now: Date,
): Promise<StoryEditionRow | null> {
  const id = crypto.randomUUID()
  const prefix = `${editionsPrefix(book)}${id}`
  const insideKey = `${prefix}/inside.pdf`
  const coverKey = `${prefix}/cover.pdf`
  await store.put(insideKey, files.inside, 'application/pdf')
  await store.put(coverKey, files.cover, 'application/pdf')
  const before = await db.select().from(storyEditions).where(eq(storyEditions.bookId, book.id))
  await dropRows(db, store, before)
  const [row] = await db
    .insert(storyEditions)
    .values({
      id,
      bookId: book.id,
      familyId: book.familyId,
      madeBy,
      pages: files.pages,
      problems: files.problems,
      insideKey,
      coverKey,
      createdAt: now,
    })
    .returning()
  // Asked once the row is there: whoever takes an answer away after this finds
  // the row and removes it. The ids go as one value, since a statement takes a hundred.
  const [still] = await db
    .select({ total: count() })
    .from(storyAnswers)
    .where(
      and(
        eq(storyAnswers.bookId, book.id),
        eq(storyAnswers.state, 'given'),
        sql`${storyAnswers.id} in (select value from json_each(${JSON.stringify(answers)}))`,
      ),
    )
  if (still?.total === answers.length) return row!
  await dropRows(db, store, [row!])
  return null
}

const editionsPrefix = (book: Pick<StoryBookRow, 'id' | 'familyId'>) =>
  `stories/${book.familyId}/${book.id}/book-`

/** Every book made of these stories, and what is left of one that was never finished. */
export async function dropEditions(
  db: ExtensionDb,
  store: Pick<StoryStore, 'removeUnder'>,
  book: Pick<StoryBookRow, 'id' | 'familyId'>,
): Promise<void> {
  await store.removeUnder(editionsPrefix(book))
  await db.delete(storyEditions).where(eq(storyEditions.bookId, book.id))
}

async function dropRows(
  db: ExtensionDb,
  store: Pick<StoryStore, 'remove'>,
  rows: StoryEditionRow[],
): Promise<void> {
  if (!rows.length) return
  await store.remove(rows.flatMap((row) => [row.insideKey, row.coverKey]))
  await db.delete(storyEditions).where(
    inArray(
      storyEditions.id,
      rows.map((row) => row.id),
    ),
  )
}

export async function purgeEditions(
  db: ExtensionDb,
  store: Pick<StoryStore, 'remove'>,
  now: Date,
): Promise<{ count: number; truncated: boolean }> {
  const old = await db
    .select()
    .from(storyEditions)
    .where(lt(storyEditions.createdAt, new Date(now.getTime() - EDITION_DAYS * DAY)))
    .limit(50)
  await dropRows(db, store, old)
  return { count: old.length, truncated: old.length === 50 }
}
