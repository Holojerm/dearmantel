// Who may do what with a family's stories, before any rule runs. Every route
// for the family starts with a member of it and a book that is that family's.
// The routes at /api/tell have no account to ask about: they start with the
// printed code, and after that with the key in the cookie of the device
// something was told on.

import { db } from '@nuxthub/db'
import type { H3Event } from 'nitro/h3'
import { z } from 'zod'

import { roomFamily, roomMembers } from '#layers/room/server/utils/room-families'
import { requireRoom } from '#layers/room/server/utils/room-access'

import { STORY_DEVICE_DAYS } from '../../shared/utils/story-types'
import type { StoryAnswerRow, StoryBookRow } from '../db/schema'
import { codeStands, findAnswer, findToldAnswer, isTheirs, type StoryWho } from './story-answers'
import { caretakerOf, findBook } from './story-books'

const idSchema = z.string().uuid()
const id = (event: H3Event, name: string) => {
  const parsed = idSchema.safeParse(getRouterParam(event, name))
  return parsed.success ? parsed.data : null
}

/**
 * Closed until the owner has seen the pages: nothing links here, and nobody
 * who finds the address can record anyone. Opening it is deleting this, with
 * its setting, in the change that prints the first question.
 */
export function requireOpen(event: H3Event): void {
  if (!useRuntimeConfig(event).stories.open) {
    throw createError({ statusCode: 404, message: 'That is not here.' })
  }
}

export async function requireStoryRoom(event: H3Event) {
  requireOpen(event)
  return requireRoom(event)
}

export async function requireBook(event: H3Event) {
  const { user, family } = await requireStoryRoom(event)
  const bookId = id(event, 'book')
  const book = bookId ? await findBook(db, family.id, bookId) : null
  if (!book) throw createError({ statusCode: 404, message: 'Those stories are not in this room.' })
  const teller = book.tellerId === user.id
  const who: StoryWho = { as: teller ? 'teller' : 'member', userId: user.id }
  return { user, family, book, teller, who }
}

const familyClosed = () =>
  createError({ statusCode: 409, message: 'This family is closed. Nothing can be added.' })

/** The same, to add to the book: not in a family that has closed. */
export async function requireTeller(event: H3Event) {
  const found = await requireBook(event)
  if (found.family.closed) throw familyClosed()
  await rateLimit(event, {
    name: 'story-tell',
    limit: 60,
    windowSeconds: 60 * 60,
    identifier: found.user.id,
  })
  return found
}

/** The same, for something only whoever looks after the book decides. */
export async function requireCaretaker(event: H3Event) {
  const found = await requireBook(event)
  const caretaker = await caretakerOf(db, found.book)
  if (caretaker?.id === found.user.id) return found
  throw createError({
    statusCode: 403,
    message: caretaker
      ? `${caretaker.name} looks after these questions. Ask them.`
      : 'Nobody looks after these questions now. Say that you will, first.',
  })
}

export interface StoryTelling {
  book: StoryBookRow
  answer: StoryAnswerRow
  who: StoryWho
}

const gone = () => createError({ statusCode: 404, message: 'That is not here any more.' })

/** An answer in this book, that this member may know of. */
export async function requireAnswer(event: H3Event) {
  const found = await requireBook(event)
  const answerId = id(event, 'answer')
  const answer = answerId ? await findAnswer(db, found.book.id, answerId) : null
  if (!answer) throw gone()
  // One still being told is known only to whoever is telling it, and one the
  // person took back only to them.
  if (answer.state === 'open' && !(await isTheirs(answer, found.who, new Date()))) throw gone()
  if (answer.state === 'away' && answer.awayByTeller && !found.teller) throw gone()
  return { ...found, answer }
}

/** The same, to add to it or change it: not in a family that has closed. */
export async function requireOpenAnswer(event: H3Event) {
  const found = await requireAnswer(event)
  if (found.family.closed) throw familyClosed()
  return found
}

const COOKIE = 'dm_tell'
const KEY = /^[A-Za-z0-9_-]{43}$/

/** The key of this device, or null when nothing was told on it. No script can read it. */
export function tellKey(event: H3Event): string | null {
  const key = getCookie(event, COOKIE)
  return key && KEY.test(key) ? key : null
}

export function ensureTellKey(event: H3Event): string {
  const kept = tellKey(event)
  const key =
    kept ??
    btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  setCookie(event, COOKIE, key, {
    httpOnly: true,
    secure: !import.meta.dev,
    sameSite: 'strict',
    path: '/api/tell',
    maxAge: STORY_DEVICE_DAYS * 24 * 60 * 60,
  })
  return key
}

/** Something told on this device: to hear, or to take back, whatever has become of the code. */
export async function requireTold(event: H3Event): Promise<StoryTelling> {
  const key = tellKey(event)
  const answerId = id(event, 'answer')
  const found = key && answerId ? await findToldAnswer(db, answerId) : null
  const who: StoryWho = { as: 'device', key: key ?? '' }
  if (!found || !(await isTheirs(found.answer, who, new Date()))) throw gone()
  return { ...found, who }
}

/**
 * The same, to go on with it or give it. Changing the code or stopping the
 * questions ends that on every device at once.
 */
export async function requireTelling(event: H3Event): Promise<StoryTelling> {
  const told = await requireTold(event)
  const family = await tellFamily(told.book.familyId)
  if (!family || family.closed || !codeStands(told.answer, told.book)) {
    throw createError({
      statusCode: 410,
      message: 'The code on that page has been changed or stopped. Ask whoever sent it to you.',
    })
  }
  return told
}

/** Something this person told as themself, whether or not they are still in that family. */
export async function requireMine(event: H3Event): Promise<StoryTelling> {
  requireOpen(event)
  const { user } = await requireUserSession(event)
  const answerId = id(event, 'answer')
  const found = answerId ? await findToldAnswer(db, answerId) : null
  const who: StoryWho = { as: 'teller', userId: user.id }
  if (!found || found.book.tellerId !== user.id || found.answer.state === 'open') throw gone()
  return { ...found, who }
}

/** The family the page at /tell is from. The room knows one only as a member sees it. */
export async function tellFamily(familyId: string) {
  const [member] = await roomMembers(db, familyId)
  return member ? roomFamily(db, member.id, familyId) : null
}
