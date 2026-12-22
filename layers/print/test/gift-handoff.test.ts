// When a gift note goes to the printer and when it does not: paid for, both
// still in the family, both addresses, one to an address, and never twice.

import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  GIFT_GIVER_MAX,
  GIFT_LIMIT_DAYS,
  GIFT_RETRY_MS,
  runGiftNotes,
} from '../server/utils/gift-handoff'
import { approveGiftNote, stopGiftNote, writeGiftNote } from '../server/utils/gift-notes'
import { PrintProviderError } from '../server/utils/print-provider'
import { refusePostTo } from '../server/utils/print-refusals'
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

const { entitlements, giftNotes, printAddresses, users, roomPostPeople } = schema
const MINUTE = 60_000
const run = (now = NOW) => runGiftNotes(db, handOffAt(now))
const setStatus = (status: string, more = {}) =>
  db.update(entitlements).set({ status, ...more } as Partial<typeof entitlements.$inferInsert>)

/** Everything a note needs. */
async function ready() {
  await live('ann', '1 Ann St')
  await live('rose', '2 Rose St')
  await pay('rose')
  return approved()
}

beforeEach(freshWorld)

describe('a note that is ready', () => {
  it('goes once, to her address and from the giver, and leaves no words behind', async () => {
    await ready()
    expect(await run()).toMatchObject({ sent: 1, failed: 0 })
    expect(world.jobs).toHaveLength(1)
    expect(world.jobs[0]).toMatchObject({
      to: { line1: '2 Rose St' },
      from: { line1: '1 Ann St' },
      description: 'Gift note',
    })
    expect(await noteTo()).toMatchObject({
      status: 'printing',
      words: '',
      greeting: '',
      signed: '',
      photoId: null,
      proofKey: null,
      householdId: 'house-rose',
      live: false,
    })
    expect(world.files.size).toBe(0)

    await run(after(15 * MINUTE))
    expect(world.jobs).toHaveLength(1)
    expect(world.told).toEqual([])
  })

  it('goes once when two runs meet', async () => {
    await ready()
    await Promise.all([run(), run()])
    expect(world.jobs).toHaveLength(1)
  })

  it('names nobody to the printer beyond the envelope', async () => {
    await ready()
    await run()
    const { to: _to, from: _from, pdf: _pdf, ...rest } = world.jobs[0]!
    expect(JSON.stringify(rest)).not.toMatch(/ann|rose|lee/i)
  })

  it('goes to where she lives on the day, not where she lived when it was written', async () => {
    await ready()
    await db
      .update(printAddresses)
      .set({ line1: '9 New St' })
      .where(eq(printAddresses.userId, 'rose'))
    await run()
    expect(world.jobs[0]!.to.line1).toBe('9 New St')
  })

  it('waits for its day, and for a day the printer works', async () => {
    await live('ann', '1 Ann St')
    await live('rose', '2 Rose St')
    await pay('rose')
    const note = await approved('rose', 'ann', { arriveBy: '2027-05-29' })
    expect(note.postOn! > '2027-05-10').toBe(true)
    expect(await run()).toMatchObject({ sent: 0 })
    await db.update(giftNotes).set({ postOn: '2027-04-23' })
    // Saturday and Sunday.
    expect(await run(new Date('2027-04-24T16:00:00Z'))).toMatchObject({ sent: 0 })
    expect(await run(new Date('2027-04-25T16:00:00Z'))).toMatchObject({ sent: 0 })
    expect(await run(new Date('2027-04-26T16:00:00Z'))).toMatchObject({ sent: 1 })
  })

  it('is never sent unread, or after its words were changed', async () => {
    await ready()
    await writeGiftNote(
      db,
      store,
      { giverId: 'ann', familyId: LEES, recipientId: 'rose' },
      { ...WORDS, words: 'Something else.' },
    )
    expect(await noteTo()).toMatchObject({ status: 'draft', proofKey: null, readAt: null })
    expect(world.files.size).toBe(0)
    expect(await approveGiftNote(db, (await noteTo())!, null, NOW)).toBe('unread')
    await run()
    expect(world.jobs).toEqual([])
  })
})

describe('paying', () => {
  it('waits, in silence, until the gazette is paid for', async () => {
    await live('ann', '1 Ann St')
    await live('rose', '2 Rose St')
    await approved()
    expect(await run()).toMatchObject({ sent: 0, waiting: 1, told: 0 })
    await pay('rose')
    expect(await run(after(15 * MINUTE))).toMatchObject({ sent: 1 })
  })

  it('does not count a gazette someone else pays for, or one for someone else', async () => {
    await live('ann', '1 Ann St')
    await live('rose', '2 Rose St')
    await approved()
    await pay('rose', 'bob')
    await pay('bob', 'ann')
    expect(await run()).toMatchObject({ sent: 0, waiting: 1 })
  })

  it('waits while a payment is late', async () => {
    await ready()
    await setStatus('past_due')
    expect(await run()).toMatchObject({ sent: 0, waiting: 1 })
  })

  it('goes for a month that was paid for and has run out', async () => {
    await ready()
    await setStatus('canceled', { currentPeriodEnd: NOW, updatedAt: NOW })
    expect(await run()).toMatchObject({ sent: 1 })
  })

  it.each([
    ['refunded', {}],
    ['chargeback', {}],
    ['canceled', { currentPeriodEnd: after(20 * DAY), updatedAt: NOW }],
  ])('is not posted once the money went back or it was ended early: %s', async (status, more) => {
    await ready()
    await setStatus(status, more)
    expect(await run()).toMatchObject({ sent: 0, failed: 1, told: 1 })
    expect(await noteTo()).toMatchObject({ status: 'failed', trouble: 'unpaid' })
    await run(after(15 * MINUTE))
    expect(world.told).toEqual(['ann:unpaid'])
  })

  it('goes for one given again after a refund', async () => {
    await ready()
    await setStatus('refunded')
    await run()
    await pay('rose', 'ann', {}, 'second')
    await db
      .update(schema.roomGazetteHouseholds)
      .set({ createdAt: after(DAY) })
      .where(eq(schema.roomGazetteHouseholds.id, 'second'))
    await approveGiftNote(db, (await noteTo())!, null, NOW)
    expect(await run(after(DAY))).toMatchObject({ sent: 1 })
  })

  it('follows its household when someone else takes over paying before its day', async () => {
    const { roomGazetteHouseholds: households } = schema
    await live('ann', '1 Ann St')
    await live('rose', '2 Rose St')
    // Two others that must not be taken for hers.
    await pay('bob', 'ann')
    await pay('rose', 'ann')
    await approved('rose', 'ann', { arriveBy: '2027-05-29' })
    await run()
    expect(await noteTo()).toMatchObject({ status: 'approved', householdId: 'house-rose' })
    await db.update(households).set({ paidBy: 'bob' }).where(eq(households.id, 'house-rose'))
    await db.update(giftNotes).set({ postOn: '2027-04-26' })
    expect(await run(new Date('2027-04-26T16:00:00Z'))).toMatchObject({ sent: 1 })
  })

  it('is stopped at the printer if the money goes back in its first hours', async () => {
    await ready()
    await run()
    await setStatus('refunded')
    await run(after(15 * MINUTE))
    expect(await noteTo()).toMatchObject({ status: 'stopped', addressKey: null })
  })
})

describe('what keeps a note from going', () => {
  it('an address that is missing: it waits, and the giver is told once', async () => {
    await live('ann', '1 Ann St')
    await pay('rose')
    await approved()
    expect(await run()).toMatchObject({ sent: 0, waiting: 1, told: 1 })
    await run(after(15 * MINUTE))
    expect(world.told).toEqual(['ann:address'])
    await live('rose', '2 Rose St')
    expect(await run(after(30 * MINUTE))).toMatchObject({ sent: 1 })
    expect(await noteTo()).toMatchObject({ trouble: null })
  })

  it('either of them leaving the family, or the family closing', async () => {
    for (const change of [
      () => (world.members = world.members.filter((one) => one.id !== 'rose')),
      () => (world.members = world.members.filter((one) => one.id !== 'ann')),
      () => (world.closed = true),
    ]) {
      await freshWorld()
      await ready()
      change()
      expect(await run()).toMatchObject({ sent: 0, failed: 1 })
      expect(await noteTo()).toMatchObject({ status: 'failed', trouble: 'left' })
    }
  })

  it('its photo leaving the room: the pages go too, paid for or not', async () => {
    const photo = {
      id: 'photo',
      familyId: LEES,
      uploadedBy: 'bob',
      storageKey: 'k',
      thumbKey: 't',
      sizeBytes: 1,
      width: 4,
      height: 3,
    }
    await db.insert(schema.roomPhotos).values(photo)
    await approved('rose', 'ann', { photoId: 'photo' })
    await run()
    expect(world.files.size).toBe(1)
    await db.delete(schema.roomPhotos)
    await run(after(15 * MINUTE))
    expect(await noteTo()).toMatchObject({
      status: 'draft',
      trouble: 'photo',
      photoId: null,
      proofKey: null,
      readAt: null,
      words: WORDS.words,
    })
    expect(world.files.size).toBe(0)
  })

  it('an address whose people asked us not to post to them, in any spelling of case', async () => {
    await ready()
    await refusePostTo(db, provider, street('2 ROSE ST', { name: 'Someone Else' }))
    expect(await run()).toMatchObject({ sent: 0, failed: 1 })
    expect(await noteTo()).toMatchObject({ trouble: 'refused' })
  })

  it('an account made today', async () => {
    await ready()
    await db.update(users).set({ createdAt: NOW }).where(eq(users.id, 'ann'))
    expect(await run()).toMatchObject({ sent: 0, waiting: 1, told: 0 })
    expect(await run(after(DAY))).toMatchObject({ sent: 1 })
  })

  it('another note to the same address in the last month, even from another giver', async () => {
    await ready()
    await live('bob', '3 Bob St')
    await pay('rose', 'bob', {}, 'bobs')
    await approved('rose', 'bob')
    const first = await run()
    expect(first).toMatchObject({ sent: 1, failed: 1 })
    expect(world.jobs).toHaveLength(1)
    const later = after((GIFT_LIMIT_DAYS + 3) * DAY)
    const loser = (await noteTo('rose', 'ann'))!.status === 'failed' ? 'ann' : 'bob'
    await approveGiftNote(
      db,
      (await noteTo('rose', loser))!,
      null,
      after((GIFT_LIMIT_DAYS + 2) * DAY),
    )
    expect(await run(later)).toMatchObject({ sent: 1 })
  })

  it('many from one giver in a month', async () => {
    await live('ann', '1 Ann St')
    for (let n = 0; n <= GIFT_GIVER_MAX; n++) {
      const id = `person-${n}`
      await db.insert(roomPostPeople).values({ id, familyId: LEES, name: id, addedBy: 'ann' })
      await live(id, `${n} Other St`, 'ann')
      await pay(id)
      await approved(id)
    }
    expect(await run()).toMatchObject({ sent: GIFT_GIVER_MAX, failed: 1 })
  })
})

describe('the printer', () => {
  const busy = new PrintProviderError('busy', 'timeout', true)

  it('is asked again under the same key when it may not have heard', async () => {
    await ready()
    world.refuse = busy
    expect(await run()).toMatchObject({ sent: 0, waiting: 1 })
    const first = (await noteTo())!
    expect(first.status).toBe('sending')
    world.refuse = null
    await db.update(giftNotes).set({ updatedAt: NOW })
    // A Saturday would do: the key runs out in a day.
    expect(await run(after(15 * MINUTE))).toMatchObject({ sent: 1 })
    expect(world.jobs[0]!.idempotencyKey).toBe(`gift-${first.id}-${NOW.getTime()}`)
  })

  it('hears the same key when the clock is between two seconds', async () => {
    await ready()
    const keys: string[] = []
    const heard: typeof provider = {
      ...provider,
      createOrder: async (job) => {
        keys.push(job.idempotencyKey)
        if (keys.length === 1) throw busy
        return provider.createOrder(job)
      },
    }
    await runGiftNotes(db, { ...handOffAt(after(123)), provider: heard })
    await runGiftNotes(db, { ...handOffAt(after(15 * MINUTE)), provider: heard })
    expect(keys).toHaveLength(2)
    expect(keys[1]).toBe(keys[0])
  })

  it('is given up on before it forgets the key, and the giver told', async () => {
    await ready()
    world.refuse = busy
    await run()
    await db.update(giftNotes).set({ updatedAt: NOW })
    world.refuse = null
    expect(await run(after(GIFT_RETRY_MS + MINUTE))).toMatchObject({ sent: 0, failed: 1, told: 1 })
    expect(world.jobs).toEqual([])
    expect(await noteTo()).toMatchObject({ status: 'failed', trouble: 'printer' })
  })

  it('saying no ends it at once, with the pages kept to try again', async () => {
    await ready()
    world.refuse = new PrintProviderError('no', 'bad_file', false)
    expect(await run()).toMatchObject({ failed: 1, told: 1 })
    expect(await noteTo()).toMatchObject({ status: 'failed', words: WORDS.words })
    world.refuse = null
    expect(await approveGiftNote(db, (await noteTo())!, null, NOW)).toBe('approved')
    expect(await run(after(DAY))).toMatchObject({ sent: 1 })
  })

  it('says it came back: the giver is told once, and never that it arrived', async () => {
    await ready()
    await run()
    world.state = 'posted'
    await run(after(2 * DAY))
    expect(world.told).toEqual([])
    world.state = 'returned'
    await run(after(4 * DAY))
    await run(after(6 * DAY))
    expect(world.told).toEqual(['ann:returned'])
  })

  it('cannot answer about one, and is asked about the others all the same', async () => {
    await ready()
    await live('bob', '3 Bob St')
    await pay('bob')
    await approved('bob')
    await run()
    const lost = (await noteTo())!.providerId!
    const deps = {
      ...handOffAt(after(2 * DAY)),
      provider: {
        ...provider,
        getOrder: async (id: string) => {
          if (id === lost) throw new Error('gone')
          return { ...(await provider.getOrder(id)), status: 'returned' as const }
        },
      },
    }
    await db
      .update(giftNotes)
      .set({ checkedAt: after(-DAY) })
      .where(eq(giftNotes.providerId, lost))
    expect(await runGiftNotes(db, deps)).toMatchObject({ failed: 1, told: 1 })
    expect(await noteTo('bob')).toMatchObject({ status: 'returned' })
    expect((await noteTo())!.checkedAt).toEqual(after(2 * DAY))
  })
})

describe('stopping', () => {
  it('is ours to do before its day, and the printer’s in its first hours', async () => {
    const note = await ready()
    expect(await stopGiftNote(db, provider, note, NOW)).toBe('stopped')
    await run()
    expect(world.jobs).toEqual([])
    await approveGiftNote(db, (await noteTo())!, null, after(-DAY))
    await run()
    expect(await stopGiftNote(db, provider, (await noteTo())!, NOW)).toBe('stopped')
  })

  it('is too late once the printer says so', async () => {
    await ready()
    await run()
    world.cancel = false
    expect(await stopGiftNote(db, provider, (await noteTo())!, NOW)).toBe('too-late')
    expect(await noteTo()).toMatchObject({ status: 'printing' })
  })
})

describe('telling the giver', () => {
  it('mentions once, after two days, a paid gift whose pages nobody has read', async () => {
    await pay('rose')
    const who = { giverId: 'ann', familyId: LEES, recipientId: 'rose' }
    await writeGiftNote(db, store, who, WORDS)
    await db.update(giftNotes).set({ updatedAt: NOW })
    await run(after(DAY))
    expect(world.told).toEqual([])
    await run(after(3 * DAY))
    await run(after(4 * DAY))
    expect(world.told).toEqual(['ann:unread'])
  })

  it('tries the email again when it could not be sent', async () => {
    await live('ann', '1 Ann St')
    await pay('rose')
    await approved()
    const deps = { ...handOffAt(NOW), tell: async () => false }
    expect(await runGiftNotes(db, deps)).toMatchObject({ told: 0 })
    expect(await noteTo()).toMatchObject({ trouble: 'address', toldAt: null })
    expect(await run(after(15 * MINUTE))).toMatchObject({ told: 1 })
  })
})
