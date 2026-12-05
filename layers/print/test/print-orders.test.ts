// A gazette from addresses to the post: who may send one, where it may go,
// the proof, the one hand-off to the printer, and stopping it.

import { env } from 'cloudflare:test'
import { drizzle } from 'drizzle-orm/d1'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import { recordGazetteHousehold } from '#layers/room/server/utils/room-gazette-post'
import type { RoomIssue } from '#layers/room/shared/utils/room-issue'
import * as schema from '~~/server/db/schema'

import { makeProof, PRINT_PHOTO_BYTES_MAX, type ProofDeps } from '../server/utils/gazette-proof'
import {
  findHousehold,
  listHouseholds,
  PRINT_HOUSEHOLDS_MAX,
  removeAddress,
  saveHousehold,
  saveReturnAddress,
} from '../server/utils/print-addresses'
import {
  gazetteHouseholdsAllowed,
  parseAllowList,
  PRINT_HOUSEHOLDS_OPEN,
} from '../server/utils/print-entitlement'
import { listOrders, postProof, refreshOrders, stopOrder } from '../server/utils/print-orders'
import {
  PrintProviderError,
  type AddressCheck,
  type PrintJob,
  type PrintJobState,
  type PrintProvider,
} from '../server/utils/print-provider'
import { gazetteMayBePosted, postableGazetteIds } from '../shared/utils/gazette-postable'
import type { PostalAddress } from '../shared/utils/print-types'

const db = drizzle(env.DB, { schema })
const { users, printAddresses, printOrders, entitlements, roomGazetteHouseholds } = schema

const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
const STONES = 'bbbbbbbb-0000-4000-8000-000000000002'
const NOW = new Date('2026-12-05T16:00:00Z')
const LATER = new Date('2026-12-05T20:00:00Z')
/** A month on, when November's gazette is two back. */
const JANUARY = new Date('2027-01-05T16:00:00Z')

const rose: PostalAddress = {
  name: 'Rose Lee',
  line1: '2418 N Burling St',
  line2: null,
  city: 'Chicago',
  state: 'IL',
  zip: '60614',
}
const anns: PostalAddress = { ...rose, name: 'Ann Lee', line1: '185 Berry St', zip: '94107' }

function printer(verdict: AddressCheck['status'] = 'deliverable') {
  const jobs: PrintJob[] = []
  const state: { fail: PrintProviderError | null; letter: Partial<PrintJobState>; stop: boolean } =
    {
      fail: null,
      letter: {},
      stop: true,
    }
  const answer = (id: string): PrintJobState => ({
    id,
    status: 'printing',
    stoppableUntil: LATER,
    expectedOn: '2026-12-14',
    postedAt: null,
    ...state.letter,
  })
  const provider: PrintProvider = {
    name: 'lob',
    mode: 'test',
    verifyAddress: async (address) =>
      verdict === 'deliverable' ? { status: verdict, address } : { status: verdict },
    async createOrder(job) {
      if (state.fail) throw state.fail
      jobs.push(job)
      return answer(`ltr_${jobs.length}`)
    },
    getOrder: async (id) => answer(id),
    cancelOrder: async () => state.stop,
  }
  return { provider, jobs, state }
}

function shelf() {
  const files = new Map<string, Uint8Array>()
  const deps: ProofDeps = {
    store: {
      get: async (key) => files.get(key) ?? null,
      put: async (key, bytes) => void files.set(key, bytes),
      remove: async (keys) => keys.forEach((key) => files.delete(key)),
    },
    // A stand-in PDF with as many pages as the document has.
    render: async (html) =>
      new TextEncoder().encode(
        '<</Type /Pages>>' +
          '<</Type /Page>>'.repeat(html.match(/<section class="page">/g)!.length),
      ),
    photoKey: async (id) => `room/${LEES}/${id}.jpg`,
    fonts: {},
    site: 'dearmantel.com',
  }
  return { files, deps }
}

const photoId = (index: number) => `cccccccc-0000-4000-8000-${String(index).padStart(12, '0')}`
function issue(count: number, files: Map<string, Uint8Array>): RoomIssue {
  const photos = Array.from({ length: count }, (_, index) => {
    files.set(`room/${LEES}/${photoId(index)}.jpg`, new Uint8Array([index]))
    return {
      id: photoId(index),
      albumId: null,
      caption: `Photo ${index}`,
      uploadedBy: 'ann',
      uploaderName: 'Ann',
      width: 1600,
      height: 1200,
      createdAt: '2026-11-02T10:00:00.000Z',
    }
  })
  return {
    family: { id: LEES, name: 'The Lee family', closed: false, organiser: true },
    id: '2026-11',
    kind: 'gazette',
    months: [{ id: '2026-11', total: count, photos }],
    places: [],
  } as RoomIssue
}

const request = (gazette: RoomIssue, householdId: string, maxPages: 4 | 6 | 8 = 4) => ({
  photoIds: gazette.months[0]!.photos.map((photo) => photo.id),
  leadId: null,
  householdId,
  maxPages,
})

/** Ann with a household and a return address, and a proof of November for it. */
async function ready(count = 3) {
  const { provider, jobs, state } = printer()
  const { files, deps } = shelf()
  const household = await saveHousehold(db, provider, 'ann', LEES, rose)
  await saveReturnAddress(db, provider, 'ann', anns)
  if (household.status !== 'saved') throw new Error(household.status)
  const gazette = issue(count, files)
  const made = await makeProof(
    db,
    deps,
    'ann',
    gazette,
    request(gazette, household.address.id),
    12,
    NOW,
  )
  if (made.status !== 'made') throw new Error(made.status)
  return { provider, jobs, state, files, deps, gazette, household: household.address, ...made }
}

beforeEach(async () => {
  await db.delete(printOrders)
  await db.delete(printAddresses)
  await db.delete(roomGazetteHouseholds)
  await db.delete(entitlements)
  await db.delete(users)
  await db.insert(users).values([
    { id: 'ann', email: 'ann@example.com', name: 'Ann' },
    { id: 'bob', email: 'bob@example.com', name: 'Bob' },
    { id: 'root', email: 'root@example.com', name: 'Root', role: 'admin' },
  ])
})

describe('who may post a gazette', () => {
  it('is an admin or someone on the list, to a number of households, and nobody else', async () => {
    const list = parseAllowList(' Ann@Example.com, ,carol@example.com ')
    expect(list).toEqual(['ann@example.com', 'carol@example.com'])
    const allowed = (id: string, email?: string, emails = list) =>
      gazetteHouseholdsAllowed(db, { id, email }, LEES, emails)
    expect(await allowed('ann', 'ann@example.com')).toBe(PRINT_HOUSEHOLDS_OPEN)
    expect(await allowed('bob', 'bob@example.com')).toBe(0)
    expect(await allowed('root', 'root@example.com', [])).toBe(PRINT_HOUSEHOLDS_OPEN)
    expect(await allowed('nobody')).toBe(0)
  })

  it('is anyone in a family that pays, to as many households as it pays for', async () => {
    const pays = async (billingRef: string, familyId: string, status: string) => {
      await db.insert(entitlements).values({ userId: 'ann', billingRef, status })
      await recordGazetteHousehold(db, {
        familyId,
        paidBy: 'ann',
        billingRef,
        shipping: {
          name: 'Rose Lee',
          line1: rose.line1,
          line2: null,
          city: rose.city,
          state: rose.state,
          postalCode: rose.zip,
          country: 'US',
        },
      })
    }
    const allowed = (id: string, familyId = LEES) =>
      gazetteHouseholdsAllowed(db, { id, email: `${id}@example.com` }, familyId, [])
    expect(await allowed('bob')).toBe(0)
    await pays('sub_1', LEES, 'active')
    expect(await allowed('ann')).toBe(1)
    // Bob does not pay; his family does.
    expect(await allowed('bob')).toBe(1)
    await pays('sub_2', LEES, 'trialing')
    // A further household whose payment failed, one that ended, and another family's.
    await pays('sub_3', LEES, 'past_due')
    await pays('sub_4', LEES, 'canceled')
    await pays('sub_5', STONES, 'active')
    expect(await allowed('bob')).toBe(2)
    expect(await allowed('bob', STONES)).toBe(1)
  })
})

describe('addresses', () => {
  it('keeps an address the printer can deliver to, and only for the person who typed it', async () => {
    const { provider } = printer()
    const saved = await saveHousehold(db, provider, 'ann', LEES, rose)
    expect(saved).toMatchObject({ status: 'saved', address: rose })
    if (saved.status !== 'saved') return
    expect(await listHouseholds(db, 'ann', LEES)).toHaveLength(1)
    expect(await listHouseholds(db, 'bob', LEES)).toEqual([])
    expect(await listHouseholds(db, 'ann', STONES)).toEqual([])
    expect(await findHousehold(db, 'bob', LEES, saved.address.id)).toBeNull()
    expect(await removeAddress(db, 'bob', saved.address.id)).toBe(false)
    expect(await removeAddress(db, 'ann', saved.address.id)).toBe(true)
    expect(await listHouseholds(db, 'ann', LEES)).toEqual([])
  })

  it('keeps nothing the printer cannot deliver to', async () => {
    for (const verdict of ['undeliverable', 'missing-unit', 'unknown-unit'] as const) {
      const { provider } = printer(verdict)
      expect(await saveHousehold(db, provider, 'ann', LEES, rose)).toEqual({ status: verdict })
      expect(await saveReturnAddress(db, provider, 'ann', anns)).toEqual({ status: verdict })
    }
    expect(await db.select().from(printAddresses)).toEqual([])
  })

  it('holds one return address a person and a dozen households a family', async () => {
    const { provider } = printer()
    await saveReturnAddress(db, provider, 'ann', anns)
    await saveReturnAddress(db, provider, 'ann', { ...anns, line1: '9 Elm St' })
    const returns = await db.select().from(printAddresses).where(eq(printAddresses.kind, 'return'))
    expect(returns.map((row) => row.line1)).toEqual(['9 Elm St'])
    for (let index = 0; index < PRINT_HOUSEHOLDS_MAX; index += 1) {
      await saveHousehold(db, provider, 'ann', LEES, { ...rose, line1: `${index} Oak St` })
    }
    expect(await saveHousehold(db, provider, 'ann', LEES, rose)).toEqual({ status: 'too-many' })
  })
})

describe('making the proof', () => {
  it('needs a household of your own and a return address', async () => {
    const { provider } = printer()
    const { files, deps } = shelf()
    const gazette = issue(2, files)
    const household = await saveHousehold(db, provider, 'ann', LEES, rose)
    if (household.status !== 'saved') throw new Error(household.status)
    const asked = request(gazette, household.address.id)
    expect(await makeProof(db, deps, 'bob', gazette, asked, 12, NOW)).toEqual({
      status: 'no-household',
    })
    expect(await makeProof(db, deps, 'ann', gazette, asked, 12, NOW)).toEqual({
      status: 'no-return-address',
    })
    await saveReturnAddress(db, provider, 'ann', anns)
    expect(await makeProof(db, deps, 'ann', issue(0, files), asked, 12, NOW)).toEqual({
      status: 'empty',
    })
  })

  it('keeps the PDF and a row that names the issue, never the photos', async () => {
    const { files, proof, household } = await ready()
    expect(proof).toMatchObject({ pageCount: 2, leftOut: [] })
    expect(files.has(`print/${LEES}/${proof.orderId}.pdf`)).toBe(true)
    const [row] = await db.select().from(printOrders)
    expect(row).toMatchObject({
      id: proof.orderId,
      familyId: LEES,
      issueId: '2026-11',
      userId: 'ann',
      householdId: household.id,
      status: 'proof',
      pageCount: 2,
      provider: 'lob',
      addressKey: null,
      providerId: null,
    })
    // A proof is not something posted.
    expect(await listOrders(db, 'ann', LEES, '2026-11')).toEqual([])
  })

  it('replaces the last proof of the issue, file and row', async () => {
    const { files, deps, gazette, household, proof } = await ready()
    const again = await makeProof(db, deps, 'ann', gazette, request(gazette, household.id), 12, NOW)
    if (again.status !== 'made') throw new Error(again.status)
    expect(files.has(`print/${LEES}/${proof.orderId}.pdf`)).toBe(false)
    expect(files.has(`print/${LEES}/${again.proof.orderId}.pdf`)).toBe(true)
    expect((await db.select().from(printOrders)).map((row) => row.id)).toEqual([
      again.proof.orderId,
    ])
  })

  it('says which photos did not fit, and refuses more than the printer takes', async () => {
    const { files, deps, household } = await ready()
    const big = issue(30, files)
    const made = await makeProof(db, deps, 'ann', big, request(big, household.id), 12, NOW)
    if (made.status !== 'made') throw new Error(made.status)
    expect(made.proof.pageCount).toBe(4)
    expect(made.proof.leftOut.length).toBeGreaterThan(0)

    files.set(`room/${LEES}/${photoId(0)}.jpg`, new Uint8Array(PRINT_PHOTO_BYTES_MAX + 1))
    expect(await makeProof(db, deps, 'ann', big, request(big, household.id), 12, NOW)).toEqual({
      status: 'too-large',
    })
  })

  it('never keeps a PDF whose pages are not the ones planned', async () => {
    const { deps, gazette, household, files } = await ready()
    const before = files.size
    const wrong = { ...deps, render: async () => new TextEncoder().encode('<</Type /Page>>') }
    await expect(
      makeProof(db, wrong, 'ann', gazette, request(gazette, household.id), 12, NOW),
    ).rejects.toThrow('gazette_page_mismatch')
    expect(files.size).toBe(before)
  })
})

describe('posting it', () => {
  it('hands it to the printer once, records where it is and drops the proof', async () => {
    const { provider, jobs, files, deps, proof, household } = await ready()
    const post = () =>
      postProof(db, { provider, store: deps.store, limit: 12 }, 'ann', LEES, proof.orderId, NOW)
    const results = await Promise.all([post(), post()])
    expect(results.map((result) => result.status).toSorted()).toEqual(['in-hand', 'posted'])
    expect(await post()).toEqual({ status: 'gone' })

    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({ to: rose, from: anns, description: 'Gazette 2026-11' })
    expect(jobs[0]!.idempotencyKey).toMatch(/^gazette-2026-11-[0-9a-f]{64}-0$/)
    expect(files.has(`print/${LEES}/${proof.orderId}.pdf`)).toBe(false)
    expect(await listOrders(db, 'ann', LEES, '2026-11')).toEqual([
      {
        id: proof.orderId,
        status: 'printing',
        live: false,
        pageCount: 2,
        householdId: household.id,
        householdName: 'Rose Lee',
        sentAt: NOW.toISOString(),
        stoppableUntil: LATER.toISOString(),
        expectedOn: '2026-12-14',
        postedAt: null,
      },
    ])
    expect(await listOrders(db, 'bob', LEES, '2026-11')).toEqual([])
    const used = await db.select({ usedAt: printAddresses.usedAt }).from(printAddresses)
    expect(used).toEqual([{ usedAt: NOW }, { usedAt: NOW }])
  })

  it('posts an issue to an address once, whoever asks and however it is typed', async () => {
    const { provider, jobs, deps, gazette, household, proof } = await ready()
    // Bob has the same house in his own list, typed his own way, and a proof
    // made before Ann posted hers.
    const bobs = await saveHousehold(db, provider, 'bob', LEES, {
      ...rose,
      name: 'Gran',
      line1: '2418  n burling ST',
      zip: '60614-2603',
    })
    await saveReturnAddress(db, provider, 'bob', anns)
    if (bobs.status !== 'saved') throw new Error(bobs.status)
    const his = await makeProof(
      db,
      deps,
      'bob',
      gazette,
      request(gazette, bobs.address.id),
      12,
      NOW,
    )
    if (his.status !== 'made') throw new Error(his.status)

    const sink = { provider, store: deps.store, limit: 12 }
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({ status: 'posted' })
    expect(await postProof(db, sink, 'bob', LEES, his.proof.orderId, NOW)).toEqual({
      status: 'already',
    })
    expect(jobs).toHaveLength(1)
    // And no new proof for it either.
    expect(
      await makeProof(db, deps, 'ann', gazette, request(gazette, household.id), 12, NOW),
    ).toEqual({
      status: 'already',
    })
    // Another month to the same house is another gazette.
    const december = { ...gazette, id: '2026-12' }
    const next = await makeProof(
      db,
      deps,
      'ann',
      december,
      request(december, household.id),
      12,
      JANUARY,
    )
    expect(next.status).toBe('made')
  })

  it('posts an issue to as many households as the family may, and no more', async () => {
    const { provider, jobs, deps, gazette, proof } = await ready()
    const sink = { provider, store: deps.store, limit: 2 }
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({ status: 'posted' })

    // A second household, posted by someone else in the family: the second place.
    const next = async (userId: string, line1: string) => {
      const home = await saveHousehold(db, provider, userId, LEES, { ...rose, line1 })
      await saveReturnAddress(db, provider, userId, anns)
      if (home.status !== 'saved') throw new Error(home.status)
      return makeProof(db, deps, userId, gazette, request(gazette, home.address.id), 2, NOW)
    }
    const second = await next('bob', '9 Elm St')
    if (second.status !== 'made') throw new Error(second.status)
    // With one place left, a proof for a third house can still be made.
    const third = await next('ann', '4 Oak St')
    if (third.status !== 'made') throw new Error(third.status)
    expect(await postProof(db, sink, 'bob', LEES, second.proof.orderId, NOW)).toEqual({
      status: 'posted',
    })
    expect(await postProof(db, sink, 'ann', LEES, third.proof.orderId, NOW)).toEqual({
      status: 'limit',
    })
    expect(await next('ann', '5 Oak St')).toEqual({ status: 'limit' })
    expect(jobs).toHaveLength(2)

    // A stopped copy gives its place back, and another month has its own.
    await stopOrder(db, provider, 'bob', LEES, second.proof.orderId, NOW)
    expect(await postProof(db, sink, 'ann', LEES, third.proof.orderId, NOW)).toEqual({
      status: 'posted',
    })
    const december = { ...gazette, id: '2026-12' }
    const home = (await listHouseholds(db, 'ann', LEES))[0]!
    const later = await makeProof(db, deps, 'ann', december, request(december, home.id), 2, JANUARY)
    expect(later.status).toBe('made')
  })

  it('goes back to a proof when the printer fails, and tries again under the same key', async () => {
    const { provider, jobs, state, files, deps, proof } = await ready()
    const sink = { provider, store: deps.store, limit: 12 }
    state.fail = new PrintProviderError('The printer refused that.', 'http_503', true)
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({
      status: 'failed',
      retry: true,
    })
    expect(await db.select().from(printOrders)).toMatchObject([
      { status: 'proof', addressKey: null },
    ])
    expect(files.has(`print/${LEES}/${proof.orderId}.pdf`)).toBe(true)
    state.fail = null
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({ status: 'posted' })
    expect(jobs[0]!.idempotencyKey).toMatch(/-0$/)
  })

  it('posts a month for two rooms side by side, each once, with the one return address', async () => {
    const { provider, jobs, state, deps, gazette, household, proof } = await ready()
    const stones = { ...gazette, family: { ...gazette.family, id: STONES, name: 'The Stones' } }
    const home = await saveHousehold(db, provider, 'ann', STONES, { ...rose, name: 'Sam Stone' })
    if (home.status !== 'saved') throw new Error(home.status)
    // The same street in another family is another household.
    const second = await makeProof(
      db,
      deps,
      'ann',
      stones,
      request(stones, home.address.id),
      1,
      NOW,
    )
    if (second.status !== 'made') throw new Error(second.status)
    // A proof in one room leaves the other room's proof where it was.
    const proofs = await db.select().from(printOrders).where(eq(printOrders.status, 'proof'))
    expect(proofs.map((row) => row.familyId).sort()).toEqual([LEES, STONES])

    const post = (familyId: string, orderId: string) =>
      postProof(db, { provider, store: deps.store, limit: 1 }, 'ann', familyId, orderId, NOW)
    // One room's printer trouble holds up nothing else.
    state.fail = new PrintProviderError('down', 'unreachable', true)
    expect(await post(LEES, proof.orderId)).toEqual({ status: 'failed', retry: true })
    state.fail = null
    expect(await post(STONES, second.proof.orderId)).toEqual({ status: 'posted' })
    expect(await post(LEES, proof.orderId)).toEqual({ status: 'posted' })
    // A room's proof posts in that room only, and a second press posts nothing more.
    expect(await post(STONES, proof.orderId)).toEqual({ status: 'gone' })
    expect(await post(LEES, proof.orderId)).toEqual({ status: 'gone' })
    expect(await post(STONES, second.proof.orderId)).toEqual({ status: 'gone' })

    expect(jobs.map((job) => [job.to.name, job.from.name])).toEqual([
      ['Sam Stone', 'Ann Lee'],
      ['Rose Lee', 'Ann Lee'],
    ])
    expect(new Set(jobs.map((job) => job.idempotencyKey)).size).toBe(2)
    expect(
      (await listOrders(db, 'ann', LEES, '2026-11')).map((order) => order.householdId),
    ).toEqual([household.id])
    expect(await listOrders(db, 'ann', STONES, '2026-11')).toHaveLength(1)
  })

  it('does not post to an address that has been removed', async () => {
    const { provider, jobs, deps, proof, household } = await ready()
    await removeAddress(db, 'ann', household.id)
    const sink = { provider, store: deps.store, limit: 12 }
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({
      status: 'no-address',
    })
    expect(await postProof(db, sink, 'bob', LEES, proof.orderId, NOW)).toEqual({ status: 'gone' })
    expect(jobs).toEqual([])
  })
})

describe('which month may be posted', () => {
  it('is this month and the one before it, by the calendar in UTC', () => {
    expect(postableGazetteIds(NOW)).toEqual(['2026-12', '2026-11'])
    expect(postableGazetteIds(new Date('2026-12-01T00:00:00Z'))).toEqual(['2026-12', '2026-11'])
    expect(postableGazetteIds(new Date('2026-11-30T23:59:59Z'))).toEqual(['2026-11', '2026-10'])
    expect(postableGazetteIds(JANUARY)).toEqual(['2027-01', '2026-12'])
    expect(gazetteMayBePosted('2026-10', NOW)).toBe(false)
    expect(gazetteMayBePosted('2027-01', NOW)).toBe(false)
  })

  it('posts this month before it is over', async () => {
    const { provider, jobs, deps, gazette, household } = await ready()
    const december = { ...gazette, id: '2026-12' }
    const made = await makeProof(db, deps, 'ann', december, request(december, household.id), 1, NOW)
    if (made.status !== 'made') throw new Error(made.status)
    const sink = { provider, store: deps.store, limit: 1 }
    expect(await postProof(db, sink, 'ann', LEES, made.proof.orderId, NOW)).toEqual({
      status: 'posted',
    })
    expect(jobs[0]!.description).toBe('Gazette 2026-12')
  })

  it('posts last month', async () => {
    const { provider, jobs, deps, gazette, proof } = await ready()
    expect(gazette.id).toBe(postableGazetteIds(NOW)[1])
    const sink = { provider, store: deps.store, limit: 1 }
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({ status: 'posted' })
    expect(jobs[0]!.description).toBe('Gazette 2026-11')
  })

  it('refuses a month two back, to a paying family and to an admin alike', async () => {
    const { provider, jobs, deps, gazette, household, proof } = await ready()
    const october = { ...gazette, id: '2026-10' }
    const asked = request(october, household.id)
    for (const limit of [1, PRINT_HOUSEHOLDS_OPEN]) {
      expect(await makeProof(db, deps, 'ann', october, asked, limit, NOW)).toEqual({
        status: 'too-old',
      })
    }
    expect(await db.$count(printOrders, eq(printOrders.issueId, '2026-10'))).toBe(0)

    // A proof of November is still good in December, and too old in January.
    const sink = { provider, store: deps.store, limit: PRINT_HOUSEHOLDS_OPEN }
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, JANUARY)).toEqual({
      status: 'too-old',
    })
    expect(jobs).toHaveLength(0)
    expect(await listOrders(db, 'ann', LEES, '2026-11')).toEqual([])
  })

  it('posts each of the two to a household once, and not a second copy of either', async () => {
    const { provider, jobs, deps, gazette, household, proof } = await ready()
    const december = { ...gazette, id: '2026-12' }
    const sink = { provider, store: deps.store, limit: 1 }
    const early = await makeProof(
      db,
      deps,
      'ann',
      december,
      request(december, household.id),
      1,
      NOW,
    )
    if (early.status !== 'made') throw new Error(early.status)
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({ status: 'posted' })
    expect(await postProof(db, sink, 'ann', LEES, early.proof.orderId, NOW)).toEqual({
      status: 'posted',
    })
    expect(jobs.map((job) => job.description)).toEqual(['Gazette 2026-11', 'Gazette 2026-12'])

    // Photos added later in December do not earn the household a second copy.
    for (const issue of [gazette, december]) {
      expect(await makeProof(db, deps, 'ann', issue, request(issue, household.id), 1, NOW)).toEqual(
        {
          status: 'already',
        },
      )
    }
    expect(
      await makeProof(db, deps, 'ann', december, request(december, household.id), 1, JANUARY),
    ).toEqual({ status: 'already' })
    expect(jobs).toHaveLength(2)
  })
})

describe('after it is posted', () => {
  it('stops a copy in time, and the issue may then be posted there again', async () => {
    const { provider, jobs, state, deps, gazette, household, proof } = await ready()
    const sink = { provider, store: deps.store, limit: 12 }
    await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)
    expect(await stopOrder(db, provider, 'bob', LEES, proof.orderId, NOW)).toBe('gone')
    expect(await stopOrder(db, provider, 'ann', LEES, proof.orderId, NOW)).toBe('stopped')
    expect(await stopOrder(db, provider, 'ann', LEES, proof.orderId, NOW)).toBe('gone')

    const again = await makeProof(db, deps, 'ann', gazette, request(gazette, household.id), 12, NOW)
    if (again.status !== 'made') throw new Error(again.status)
    await postProof(db, sink, 'ann', LEES, again.proof.orderId, NOW)
    // The stopped letter must not answer for the new one at the printer.
    expect(jobs[1]!.idempotencyKey).not.toBe(jobs[0]!.idempotencyKey)

    state.stop = false
    expect(await stopOrder(db, provider, 'ann', LEES, again.proof.orderId, NOW)).toBe('too-late')
    const orders = await listOrders(db, 'ann', LEES, '2026-11')
    expect(orders.map((order) => [order.status, order.stoppableUntil]).toSorted()).toEqual([
      ['printing', null],
      ['stopped', null],
    ])
  })

  it('asks the printer where a copy is at most hourly, and says when it is posted', async () => {
    const { provider, state, deps, proof } = await ready()
    await postProof(db, { provider, store: deps.store, limit: 12 }, 'ann', LEES, proof.orderId, NOW)
    state.letter = { status: 'posted', stoppableUntil: null, postedAt: LATER }

    const soon = new Date(NOW.getTime() + 30 * 60 * 1000)
    await refreshOrders(db, provider, 'ann', LEES, '2026-11', soon)
    expect((await listOrders(db, 'ann', LEES, '2026-11'))[0]!.status).toBe('printing')

    await refreshOrders(db, provider, 'ann', LEES, '2026-11', new Date(LATER.getTime() + 1000))
    expect((await listOrders(db, 'ann', LEES, '2026-11'))[0]).toMatchObject({
      status: 'posted',
      postedAt: LATER.toISOString(),
      stoppableUntil: null,
    })
  })

  it('keeps what was posted when the household is removed, without its name', async () => {
    const { provider, deps, proof, household } = await ready()
    await postProof(db, { provider, store: deps.store, limit: 12 }, 'ann', LEES, proof.orderId, NOW)
    await removeAddress(db, 'ann', household.id)
    expect((await listOrders(db, 'ann', LEES, '2026-11'))[0]).toMatchObject({
      status: 'printing',
      householdId: null,
      householdName: null,
    })
  })
})
