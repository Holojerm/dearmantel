// What is kept of a gift note, of someone who only gets post, and of their
// address: the nightly sweep, a giver's deleted account, and joining the family.

import { eq } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  gazettePeople,
  addPostPerson,
  clearPostPeopleNeedsForTest,
  keepPostPeopleWith,
  mayChangePostPerson,
  POST_PEOPLE_MAX,
  POST_PERSON_UNPAID_DAYS,
  postPeopleOfDeleted,
  purgePostPeople,
  whoIsNow,
} from '#layers/room/server/utils/room-post-people'

import type { PostalAddress } from '../shared/utils/print-types'
import { GIFT_SETTLED_DAYS, GIFT_UNPAID_DAYS } from '../shared/utils/gift-types'
import { runGiftNotes } from '../server/utils/gift-handoff'
import { writeGiftNote } from '../server/utils/gift-notes'
import {
  giftNotesOfDeleted,
  purgeGiftNotes,
  purgeOrphanAddresses,
} from '../server/utils/gift-purge'
import {
  answerJoin,
  clearPostPersonMoversForTest,
  joinQuestions,
  registerPostPersonMover,
  removePostPerson,
  sayJoined,
} from '../server/utils/post-person-joins'
import {
  addressShared,
  findAddress,
  placeKey,
  saveAddressFor,
} from '../server/utils/print-addresses'
import { allowPostTo, mayPostTo, refusePostTo } from '../server/utils/print-refusals'
import {
  after,
  approved,
  DAY,
  db,
  freshWorld,
  handOffAt,
  LEES,
  live,
  noteTo,
  NOW,
  pay,
  provider,
  schema,
  store,
  street,
  WORDS,
  world,
} from './gift-world'

const { giftNotes, printAddresses, printOrders, roomPostPeople, roomGazetteHouseholds, users } =
  schema
const all = (statements: unknown[]) =>
  db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])

/** Nana has no account. Ann added her. */
const addNana = (more: Partial<typeof roomPostPeople.$inferInsert> = {}) =>
  db
    .insert(roomPostPeople)
    .values({ id: 'nana', familyId: LEES, name: 'Nana', addedBy: 'ann', createdAt: NOW, ...more })

const names = async (viewer: string | null) =>
  (await gazettePeople(db, LEES, viewer)).filter((one) => one.postOnly).map((one) => one.name)

beforeEach(async () => {
  clearPostPeopleNeedsForTest()
  clearPostPersonMoversForTest()
  await freshWorld()
})

describe('someone with no account', () => {
  it('is seen only by whoever added them until a gazette is paid for them', async () => {
    await addNana()
    expect([await names('ann'), await names('bob'), await names(null)]).toEqual([['Nana'], [], []])
    await pay('nana')
    expect([await names('bob'), await names(null)]).toEqual([['Nana'], ['Nana']])
  })

  it('may be changed by whoever added them or pays, and nobody else', async () => {
    await addNana()
    const may = (id: string) => mayChangePostPerson(db, LEES, 'nana', id)
    expect([await may('ann'), await may('bob')]).toEqual([true, false])
    await pay('nana', 'bob')
    expect(await may('bob')).toBe(true)
    expect(await mayChangePostPerson(db, 'another-family', 'nana', 'ann')).toBe(false)
  })

  it('counts towards a limit for whoever adds them', async () => {
    const add = () => addPostPerson(db, { familyId: LEES, addedBy: 'ann', name: 'One' })
    for (let n = 0; n < POST_PEOPLE_MAX; n++) expect((await add()).status).toBe('added')
    expect(await add()).toEqual({ status: 'too-many' })
  })

  it('is deleted after a week if nobody pays, unless a note is being written', async () => {
    await addNana()
    const later = NOW.getTime() + (POST_PERSON_UNPAID_DAYS + 1) * DAY
    expect(await purgePostPeople(db, { now: NOW.getTime() })).toMatchObject({ count: 0 })
    keepPostPeopleWith((the) => the.select({ id: giftNotes.recipientId }).from(giftNotes))
    await writeGiftNote(db, store, { giverId: 'ann', familyId: LEES, recipientId: 'nana' }, WORDS)
    expect(await purgePostPeople(db, { now: later })).toMatchObject({ count: 0 })
    await db.delete(giftNotes)
    expect(await purgePostPeople(db, { now: later })).toMatchObject({ count: 1 })
  })
})

describe('the address of someone with no account', () => {
  const save = (userId: string, line1: string) =>
    saveAddressFor(db, provider, { familyId: LEES, userId }, 'nana', street(line1))

  it('is corrected by whoever typed it before anyone pays, and then by who pays', async () => {
    await addNana()
    expect(await save('ann', '1 Wrong St')).toMatchObject({ status: 'saved' })
    expect(await save('ann', '1 Right St')).toMatchObject({ status: 'saved' })
    expect(await save('bob', '6 Bob St')).toEqual({ status: 'has-one' })
    await pay('nana', 'bob')
    expect(await save('ann', '7 Ann St')).toEqual({ status: 'has-one' })
    expect(await save('bob', '6 Bob St')).toMatchObject({ status: 'saved' })
  })

  it('cannot be one whose people asked us not to post to them', async () => {
    await addNana()
    await refusePostTo(db, provider, street('1 Quiet St'))
    expect(await save('ann', '1 Quiet St')).toEqual({ status: 'refused' })
    expect(await findAddress(db, 'nana')).toBeNull()
    expect(await mayPostTo(db, street('2 Quiet St'))).toBe(true)
  })

  it('is refused however they spelled it to us, and allowed again the same way', async () => {
    const official = street('24 N Quiet St')
    const checker = {
      verifyAddress: async () => ({ status: 'deliverable' as const, address: official }),
    }
    const asWritten = street('24 North Quiet Street')
    await refusePostTo(db, checker, asWritten)
    expect(await mayPostTo(db, official)).toBe(false)
    expect(await mayPostTo(db, asWritten)).toBe(false)
    await allowPostTo(db, checker, asWritten)
    expect(await mayPostTo(db, official)).toBe(true)
    expect(await mayPostTo(db, asWritten)).toBe(true)
  })

  it('is refused as it was written when the post office does not know it', async () => {
    const checker = { verifyAddress: async () => ({ status: 'undeliverable' as const }) }
    expect(await refusePostTo(db, checker, street('9 Lost Ln'))).toEqual({
      found: false,
      paidFor: 0,
    })
    expect(await mayPostTo(db, street('9 Lost Ln'))).toBe(false)
  })

  it('says when somebody is paying to have a gazette posted there', async () => {
    const checker = {
      verifyAddress: async (address: PostalAddress) => ({
        status: 'deliverable' as const,
        address,
      }),
    }
    await live('rose', '2 Rose St')
    await live('bob', '3 Bob St')
    await pay('rose')
    expect(await refusePostTo(db, checker, street('2 Rose St'))).toEqual({
      found: true,
      paidFor: 1,
    })
    expect(await refusePostTo(db, checker, street('3 Bob St'))).toEqual({ found: true, paidFor: 0 })
  })

  it('is told apart from others, whatever the name on it, and not by family', async () => {
    await live('rose', '2 Rose St')
    await live('nana', '2 rose st', 'ann')
    expect(await addressShared(db, LEES, 'nana', ['rose'])).toBe(true)
    expect(await addressShared(db, LEES, 'nana', ['nana'])).toBe(false)
    expect(await addressShared(db, LEES, 'nobody', ['rose'])).toBe(false)
    expect(await placeKey(street('2 Rose St', { name: 'A' }))).toBe(
      await placeKey(street('2 ROSE ST', { name: 'B' })),
    )
  })

  it('goes with them: the sweep leaves no address of nobody', async () => {
    await addNana()
    await live('nana', '1 Nana St', 'ann')
    await live('rose', '2 Rose St')
    await live('gone', '3 Gone St', 'ann')
    await db.update(users).set({ email: 'deleted-bob@deleted.invalid' }).where(eq(users.id, 'bob'))
    await live('bob', '4 Bob St')
    expect(await purgeOrphanAddresses(db)).toMatchObject({ count: 2 })
    const left = await db.select().from(printAddresses)
    expect(left.map((row) => row.userId).toSorted()).toEqual(['nana', 'rose'])
  })
})

describe('the nightly sweep of notes', () => {
  it('drops one nobody paid for, with its pages, and keeps one that is paid for', async () => {
    await approved('rose')
    await approved('bob')
    await pay('bob')
    await db.update(giftNotes).set({ updatedAt: NOW })
    const now = NOW.getTime() + (GIFT_UNPAID_DAYS + 1) * DAY
    expect(await purgeGiftNotes(db, store, { now: NOW.getTime() })).toMatchObject({ count: 0 })
    expect(await purgeGiftNotes(db, store, { now })).toMatchObject({ count: 1 })
    expect([await noteTo('rose'), (await noteTo('bob'))?.words]).toEqual([null, WORDS.words])
    expect([...world.files.keys()]).toEqual([`print/${LEES}/gift-ann-bob.pdf`])
  })

  it('keeps no words of a stopped one after a month, and nothing once the household is gone', async () => {
    await pay('rose')
    await approved('rose')
    await db.update(giftNotes).set({ status: 'stopped', updatedAt: NOW })
    const now = NOW.getTime() + (GIFT_SETTLED_DAYS + 1) * DAY
    await purgeGiftNotes(db, store, { now })
    expect(await noteTo()).toMatchObject({ words: '', proofKey: null })
    expect(world.files.size).toBe(0)
    await db.delete(roomGazetteHouseholds)
    await db.update(giftNotes).set({ updatedAt: NOW })
    await purgeGiftNotes(db, store, { now })
    expect(await noteTo()).toBeNull()
  })

  it('drops a stopped one nobody paid for as soon as an unpaid draft', async () => {
    await approved('rose')
    await db.update(giftNotes).set({ status: 'stopped', updatedAt: NOW })
    const now = NOW.getTime() + (GIFT_UNPAID_DAYS + 1) * DAY
    expect(await purgeGiftNotes(db, store, { now })).toMatchObject({ count: 1 })
  })

  it('takes more than one night over more notes than a statement can name', async () => {
    const rows = Array.from({ length: 130 }, (_, n) => ({
      familyId: LEES,
      giverId: `giver-${n}`,
      recipientId: 'rose',
      status: 'draft' as const,
      provider: 'lob',
      updatedAt: NOW,
    }))
    for (let at = 0; at < rows.length; at += 5) {
      await db.insert(giftNotes).values(rows.slice(at, at + 5))
    }
    const now = NOW.getTime() + (GIFT_UNPAID_DAYS + 1) * DAY
    // The sweep passes a limit of its own.
    expect(await purgeGiftNotes(db, store, { now, limit: 500 })).toMatchObject({ truncated: true })
    await purgeGiftNotes(db, store, { now, limit: 500 })
    expect(await db.select().from(giftNotes)).toEqual([])
  })

  it('finds the notes of an account deleted by older code', async () => {
    await pay('rose')
    await approved('rose')
    await db.update(users).set({ email: 'deleted-ann@deleted.invalid' }).where(eq(users.id, 'ann'))
    expect(await purgeGiftNotes(db, store)).toMatchObject({ count: 1 })
    expect(world.files.size).toBe(0)
  })
})

describe('a giver deleting their account', () => {
  it('takes their unposted notes, and the people and addresses only they were using', async () => {
    await addNana()
    await live('nana', '1 Nana St', 'ann')
    await addNana({ id: 'opa', name: 'Opa' })
    await live('opa', '2 Opa St', 'ann')
    await pay('opa', 'bob')
    await live('rose', '3 Rose St', 'ann')
    await approved('nana')
    await all([...giftNotesOfDeleted(db, 'ann'), ...postPeopleOfDeleted(db, 'ann')])
    expect(await db.select().from(giftNotes)).toEqual([])
    const left = await db.select().from(printAddresses)
    expect(left.map((row) => row.userId).toSorted()).toEqual(['opa', 'rose'])
    expect(await db.select().from(roomPostPeople)).toMatchObject([{ id: 'opa', addedBy: null }])
  })

  it('leaves one already posted, naming nobody, and so does its reader’s', async () => {
    await live('ann', '1 Ann St')
    await live('rose', '2 Rose St')
    await pay('rose')
    await approved()
    await runGiftNotes(db, handOffAt(NOW))
    await all(giftNotesOfDeleted(db, 'ann'))
    await all(giftNotesOfDeleted(db, 'rose'))
    expect(await db.select().from(giftNotes)).toMatchObject([
      { giverId: null, recipientId: null, status: 'printing', words: '' },
    ])
  })
})

describe('joining the family', () => {
  const ask = (by: string, member: string | null) => sayJoined(db, LEES, by, 'nana', member)
  const answer = (member: string, yes = true) => answerJoin(db, LEES, member, 'nana', yes, NOW)

  beforeEach(async () => {
    await addNana()
    await live('nana', '1 Nana St', 'ann')
  })

  it('moves nothing until the member says yes, and shows them a state and no street', async () => {
    await pay('nana')
    expect(await ask('bob', 'rose')).toBe('gone')
    expect(await ask('ann', 'stranger')).toBe('not-member')
    expect(await ask('ann', 'rose')).toBe('asked')
    const asked = await joinQuestions(db, LEES, 'rose')
    expect(asked).toEqual([
      { personId: 'nana', name: 'Nana', askedBy: 'Ann', addressState: 'IL', also: [] },
    ])
    expect(await joinQuestions(db, LEES, 'bob')).toEqual([])
    expect(await answer('bob')).toBe('gone')
    expect(await db.select().from(roomGazetteHouseholds)).toMatchObject([{ forUser: 'nana' }])
  })

  it('cannot be oneself, nor be said by whoever added them once somebody else pays', async () => {
    expect(await ask('ann', 'ann')).toBe('not-you')
    await pay('nana', 'bob')
    expect(await ask('bob', 'bob')).toBe('not-you')
    expect(await ask('ann', 'rose')).toBe('gone')
    expect(await ask('bob', 'rose')).toBe('asked')
  })

  it('on a yes moves the gazette, the note, the orders and the address', async () => {
    await pay('nana')
    await approved('nana')
    await db.insert(printOrders).values({
      familyId: LEES,
      issueId: '2027-03',
      userId: 'ann',
      recipientId: 'nana',
      pageCount: 2,
      status: 'posted',
      provider: 'lob',
    } as typeof printOrders.$inferInsert)
    registerPostPersonMover({
      holds: async (_the, id) => (id === 'nana' ? 'the things she said' : null),
      move: (the, from, to) => [
        the
          .update(users)
          .set({ name: `${from} is ${to}` })
          .where(eq(users.id, to)),
      ],
    })
    await ask('ann', 'rose')
    // Asked with everything a yes would hand over in front of her.
    expect(await joinQuestions(db, LEES, 'rose')).toMatchObject([{ also: ['the things she said'] }])
    expect(await answer('rose')).toBe('joined')
    expect(await db.select().from(roomGazetteHouseholds)).toMatchObject([{ forUser: 'rose' }])
    expect(await db.select().from(printOrders)).toMatchObject([{ recipientId: 'rose' }])
    expect(await noteTo('rose')).toMatchObject({ status: 'approved' })
    // Still the payer's typing, so hers replaces it the day she saves one.
    expect(await findAddress(db, 'rose')).toMatchObject({ line1: '1 Nana St', typedBy: 'ann' })
    expect(await whoIsNow(db, 'nana')).toBe('rose')
    expect(await names('ann')).toEqual([])
    const [rose] = await db.select().from(users).where(eq(users.id, 'rose'))
    expect(rose!.name).toBe('nana is rose')
  })

  it('keeps the address the member saved themself', async () => {
    await live('rose', '9 Own St')
    await ask('ann', 'rose')
    await answer('rose')
    expect(await db.select().from(printAddresses)).toMatchObject([{ line1: '9 Own St' }])
  })

  it('is refused while the member gets a gazette of their own', async () => {
    await ask('ann', 'rose')
    await pay('rose', 'bob')
    expect(await ask('ann', 'rose')).toBe('has-gazette')
    expect(await answer('rose')).toBe('has-gazette')
  })

  it('on a no asks no more, and changes nothing', async () => {
    await ask('ann', 'rose')
    expect(await answer('rose', false)).toBe('declined')
    expect(await joinQuestions(db, LEES, 'rose')).toEqual([])
    expect(await names('ann')).toEqual(['Nana'])
  })

  it('keeps one note where a giver wrote to both', async () => {
    await approved('rose')
    await approved('nana')
    await ask('ann', 'rose')
    expect(await answer('rose')).toBe('joined')
    expect(await db.select().from(giftNotes)).toHaveLength(2)
  })

  it('can be undone altogether: the person, the address and the note', async () => {
    await approved('nana')
    await removePostPerson(db, store, 'nana')
    for (const table of [giftNotes, printAddresses, roomPostPeople]) {
      expect(await db.select().from(table)).toEqual([])
    }
    expect(world.files.size).toBe(0)
    expect(after(0)).toEqual(NOW)
  })
})
