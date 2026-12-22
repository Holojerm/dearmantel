// A gazette from addresses to the post: who may send one, who it may go to,
// each person's one address, the proof, the one hand-off to the printer, and
// stopping it. A household is a member of the family, and a copy goes to that
// member's own address as it is when posted (owner, 2026-12-05).

import { env } from 'cloudflare:test'
import { drizzle } from 'drizzle-orm/d1'
import { eq } from 'drizzle-orm'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  clearRoomFamiliesForTest,
  registerRoomFamilies,
} from '#layers/room/server/utils/room-families'
import { recordGazetteHousehold } from '#layers/room/server/utils/room-gazette-post'
import type { RoomIssue } from '#layers/room/shared/utils/room-issue'
import * as schema from '~~/server/db/schema'

import { makeProof, PRINT_PHOTO_BYTES_MAX, type ProofDeps } from '../server/utils/gazette-proof'
import {
  addressStates,
  findAddress,
  removeAddress,
  saveAddressFor,
  saveOwnAddress,
  typedAddresses,
} from '../server/utils/print-addresses'
import {
  gazetteHouseholdsAllowed,
  parseAllowList,
  PRINT_HOUSEHOLDS_OPEN,
} from '../server/utils/print-entitlement'
import {
  listOrders,
  postProof,
  recipientsPosted,
  refreshOrders,
  stopOrder,
} from '../server/utils/print-orders'
import { postRecipients } from '../server/utils/print-recipients'
import {
  PrintProviderError,
  type AddressCheck,
  type PrintJob,
  type PrintJobState,
  type PrintProvider,
} from '../server/utils/print-provider'
import { gazetteMayBePosted, postableGazetteIds } from '../shared/utils/gazette-postable'
import { postalAddressSchema, type PostalAddress } from '../shared/utils/print-types'

const db = drizzle(env.DB, { schema })
const { users, printAddresses, printOrders, entitlements, roomGazetteHouseholds } = schema

const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
const STONES = 'bbbbbbbb-0000-4000-8000-000000000002'
const NOW = new Date('2026-12-05T16:00:00Z')
const LATER = new Date('2026-12-05T20:00:00Z')
/** A month on, when November's gazette is two back. */
const JANUARY = new Date('2027-01-05T16:00:00Z')

/** Gran's address, which is Rose's own: Ann posts to it and never sees it. */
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
      takenOn: null,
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

const request = (gazette: RoomIssue, recipientId = 'rose', maxPages: 4 | 6 | 8 = 4) => ({
  photoIds: gazette.months[0]!.photos.map((photo) => photo.id),
  leadId: null,
  recipientId,
  maxPages,
  edits: {},
  greeting: '',
  afterword: '',
})

/** Everyone in the Lees may be posted to, up to a dozen copies an issue. */
const OPEN = { limit: 12, recipients: ['ann', 'bob', 'rose'] }
const NAMES = new Map([
  ['ann', 'Ann'],
  ['bob', 'Bob'],
  ['rose', 'Gran'],
])

/** Rose with her own address, Ann with hers, and Ann's proof of November for Rose. */
async function ready(count = 3) {
  const { provider, jobs, state } = printer()
  const { files, deps } = shelf()
  await saveOwnAddress(db, provider, 'rose', rose)
  await saveOwnAddress(db, provider, 'ann', anns)
  const gazette = issue(count, files)
  const made = await makeProof(db, deps, 'ann', gazette, request(gazette), OPEN, NOW)
  if (made.status !== 'made') throw new Error(made.status)
  return { provider, jobs, state, files, deps, gazette, ...made }
}

const sinkOf = (
  provider: PrintProvider,
  deps: ProofDeps,
  limit = 12,
  recipients = OPEN.recipients,
) => ({ provider, store: deps.store, limit, recipients })

beforeEach(async () => {
  clearRoomFamiliesForTest()
  await db.delete(printOrders)
  await db.delete(printAddresses)
  await db.delete(roomGazetteHouseholds)
  await db.delete(entitlements)
  await db.delete(users)
  await db.insert(users).values([
    { id: 'ann', email: 'ann@example.com', name: 'Ann' },
    { id: 'bob', email: 'bob@example.com', name: 'Bob' },
    { id: 'rose', email: 'rose@example.com', name: 'Rose' },
    { id: 'root', email: 'root@example.com', name: 'Root', role: 'admin' },
  ])
})

async function pays(billingRef: string, familyId: string, status: string, forUser = 'rose') {
  await db.insert(entitlements).values({ userId: 'ann', billingRef, status })
  await recordGazetteHousehold(db, { familyId, paidBy: 'ann', forUser, billingRef })
}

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
    const allowed = (id: string, familyId = LEES) =>
      gazetteHouseholdsAllowed(db, { id, email: `${id}@example.com` }, familyId, [])
    expect(await allowed('bob')).toBe(0)
    await pays('sub_1', LEES, 'active')
    expect(await allowed('ann')).toBe(1)
    // Bob does not pay; his family does.
    expect(await allowed('bob')).toBe(1)
    await pays('sub_2', LEES, 'trialing', 'bob')
    // A further household whose payment failed, one that ended, and another family's.
    await pays('sub_3', LEES, 'past_due', 'ann')
    await pays('sub_4', LEES, 'canceled', 'ann')
    await pays('sub_5', STONES, 'active')
    expect(await allowed('bob')).toBe(2)
    expect(await allowed('bob', STONES)).toBe(1)
  })
})

describe('who it may go to', () => {
  beforeEach(() => {
    registerRoomFamilies({
      family: async () => null,
      familiesOf: async () => [],
      members: async (_db, familyId) =>
        familyId === LEES
          ? [
              { id: 'ann', name: 'Ann' },
              { id: 'bob', name: 'Bob' },
              { id: 'rose', name: 'Gran' },
            ]
          : [],
      start: async () => ({ status: 'unavailable' }),
    })
  })

  it('is each member the family pays for, by name and state, and never their address', async () => {
    const { provider } = printer()
    await saveOwnAddress(db, provider, 'rose', rose)
    expect(await postRecipients(db, LEES, '2027-03', false)).toEqual([])
    await pays('sub_1', LEES, 'active')
    // Bob's has ended, and an ended household is posted to nobody.
    await pays('sub_2', LEES, 'canceled', 'bob')
    const paid = await postRecipients(db, LEES, '2027-03', false)
    expect(paid).toEqual([{ id: 'rose', name: 'Gran', addressState: 'IL' }])
    expect(JSON.stringify(paid)).not.toContain(rose.line1)
  })

  it('is everyone in the family for someone who may post without paying', async () => {
    const { provider } = printer()
    await saveOwnAddress(db, provider, 'rose', rose)
    expect(await postRecipients(db, LEES, '2027-03', true)).toEqual([
      { id: 'ann', name: 'Ann', addressState: null },
      { id: 'bob', name: 'Bob', addressState: null },
      { id: 'rose', name: 'Gran', addressState: 'IL' },
    ])
  })
})

describe('addresses', () => {
  const ANN = { familyId: LEES, userId: 'ann' }
  const BOB = { familyId: LEES, userId: 'bob' }
  const elsewhere = { ...rose, line1: '1 Other St', state: 'OH' }

  it('keeps one address a person, which only they change or remove', async () => {
    const { provider } = printer()
    const saved = await saveOwnAddress(db, provider, 'ann', anns)
    expect(saved).toMatchObject({ status: 'saved', address: anns })
    await saveOwnAddress(db, provider, 'ann', { ...anns, line1: '9 Elm St' })
    const rows = await db.select().from(printAddresses)
    expect(rows.map((row) => [row.userId, row.kind, row.line1])).toEqual([
      ['ann', 'return', '9 Elm St'],
    ])
    expect(await findAddress(db, 'bob')).toBeNull()
    expect(await removeAddress(db, 'bob', rows[0]!.id)).toBe(false)
    expect(await removeAddress(db, 'ann', rows[0]!.id)).toBe(true)
    expect(await findAddress(db, 'ann')).toBeNull()
  })

  it('keeps nothing the printer cannot deliver to', async () => {
    for (const verdict of ['undeliverable', 'missing-unit', 'unknown-unit'] as const) {
      const { provider } = printer(verdict)
      expect(await saveOwnAddress(db, provider, 'ann', anns)).toEqual({ status: verdict })
      expect(await saveAddressFor(db, provider, ANN, 'rose', rose)).toEqual({ status: verdict })
    }
    expect(await db.select().from(printAddresses)).toEqual([])
  })

  it('lets someone type one for a member who has none, and correct it while they pay for that member', async () => {
    const { provider } = printer()
    expect(await saveAddressFor(db, provider, ANN, 'rose', rose)).toEqual({
      status: 'saved',
      state: 'IL',
    })
    expect(await findAddress(db, 'rose')).toMatchObject({ ...rose, typedBy: 'ann' })
    expect(await findAddress(db, 'ann')).toBeNull()

    // Not paying yet, she is not shown it and cannot type over it.
    expect(await typedAddresses(db, ANN)).toEqual(new Map())
    const early = await saveAddressFor(db, provider, ANN, 'rose', elsewhere)
    expect(early).toEqual({ status: 'has-one' })

    // Paying, she sees it whole and corrects it.
    await pays('sub_1', LEES, 'active')
    expect((await typedAddresses(db, ANN)).get('rose')?.address).toMatchObject(rose)
    expect(await saveAddressFor(db, provider, ANN, 'rose', elsewhere)).toEqual({
      status: 'saved',
      state: 'OH',
    })
    expect((await typedAddresses(db, ANN)).get('rose')?.address).toMatchObject(elsewhere)
    expect(await db.select().from(printAddresses)).toHaveLength(1)
    // She cannot take it away: that is Gran's.
    expect(await removeAddress(db, 'ann', (await findAddress(db, 'rose'))!.id)).toBe(false)
  })

  it('is the member’s alone once they save one themself, even the same one', async () => {
    const { provider } = printer()
    await saveAddressFor(db, provider, ANN, 'rose', rose)
    await pays('sub_1', LEES, 'active')
    expect(await saveOwnAddress(db, provider, 'rose', rose)).toMatchObject({
      address: { ...rose, typedForThem: false },
    })
    expect(await typedAddresses(db, ANN)).toEqual(new Map())
    expect(await saveAddressFor(db, provider, ANN, 'rose', elsewhere)).toEqual({
      status: 'has-one',
    })
    expect(await findAddress(db, 'rose')).toMatchObject(rose)
    expect(await addressStates(db, ['rose', 'ann'])).toEqual(new Map([['rose', 'IL']]))
  })

  it('leaves the member’s own alone when they save it while the payer’s is being checked', async () => {
    const { provider } = printer()
    await saveAddressFor(db, provider, ANN, 'rose', rose)
    await pays('sub_1', LEES, 'active')
    const slow: PrintProvider = {
      ...provider,
      async verifyAddress(address) {
        await saveOwnAddress(db, provider, 'rose', rose)
        return { status: 'deliverable', address }
      },
    }
    expect(await saveAddressFor(db, slow, ANN, 'rose', elsewhere)).toEqual({ status: 'has-one' })
    expect(await findAddress(db, 'rose')).toMatchObject({ ...rose, typedBy: null })
  })

  it('refuses a payer who is not paying for that member', async () => {
    const { provider } = printer()
    await saveAddressFor(db, provider, ANN, 'rose', rose)
    const refused = async (payer: typeof ANN) => {
      expect(await typedAddresses(db, payer)).toEqual(new Map())
      expect(await saveAddressFor(db, provider, payer, 'rose', elsewhere)).toEqual({
        status: 'has-one',
      })
    }
    // Ann pays for Bob, for Gran in another family, and once paid for Gran here.
    await pays('sub_1', LEES, 'active', 'bob')
    await pays('sub_2', STONES, 'active')
    await pays('sub_3', LEES, 'canceled')
    await refused(ANN)
    // Bob pays for nobody, though Ann pays for Gran now.
    await pays('sub_4', LEES, 'active')
    await refused(BOB)
    expect(await findAddress(db, 'rose')).toMatchObject(rose)
  })

  it('lets whoever pays next type another, without showing them the one before', async () => {
    const { provider } = printer()
    await saveAddressFor(db, provider, ANN, 'rose', rose)
    await db.insert(entitlements).values({ userId: 'bob', billingRef: 'sub_b', status: 'active' })
    await recordGazetteHousehold(db, {
      familyId: LEES,
      paidBy: 'bob',
      forUser: 'rose',
      billingRef: 'sub_b',
    })
    expect(await typedAddresses(db, BOB)).toEqual(new Map([['rose', { address: null }]]))
    await saveAddressFor(db, provider, BOB, 'rose', elsewhere)
    expect((await typedAddresses(db, BOB)).get('rose')?.address).toMatchObject(elsewhere)
    expect(await typedAddresses(db, ANN)).toEqual(new Map())
  })

  it('takes addresses in the United States only', () => {
    const { name, line1, line2, city, state, zip } = anns
    expect(postalAddressSchema.safeParse({ name, line1, line2, city, state, zip }).success).toBe(
      true,
    )
    for (const abroad of [
      { city: 'Toronto', state: 'ON', zip: 'M5V 2T6' },
      { city: 'London', state: '', zip: 'SW1A 1AA' },
      // A state and a foreign code, and the other way about.
      { city: 'Toronto', state: 'NY', zip: 'M5V 2T6' },
      { city: 'Berlin', state: 'BE', zip: '10115' },
    ]) {
      expect(postalAddressSchema.safeParse({ name, line1, line2, ...abroad }).success).toBe(false)
    }
  })

  it('takes one of two payers adding an address at once, and refuses the other', async () => {
    const { provider } = printer()
    const results = await Promise.all([
      saveAddressFor(db, provider, ANN, 'rose', rose),
      saveAddressFor(db, provider, BOB, 'rose', elsewhere),
    ])
    expect(results.map((result) => result.status).toSorted()).toEqual(['has-one', 'saved'])
    expect(await db.$count(printAddresses, eq(printAddresses.userId, 'rose'))).toBe(1)
  })
})

describe('making the proof', () => {
  it('needs someone it may go to, their address and the poster’s own', async () => {
    const { provider } = printer()
    const { files, deps } = shelf()
    const gazette = issue(2, files)
    const asked = request(gazette)
    expect(
      await makeProof(db, deps, 'ann', gazette, asked, { limit: 12, recipients: ['bob'] }, NOW),
    ).toEqual({ status: 'not-recipient' })
    expect(await makeProof(db, deps, 'ann', gazette, asked, OPEN, NOW)).toEqual({
      status: 'no-address',
    })
    await saveOwnAddress(db, provider, 'rose', rose)
    expect(await makeProof(db, deps, 'ann', gazette, asked, OPEN, NOW)).toEqual({
      status: 'no-return-address',
    })
    await saveOwnAddress(db, provider, 'ann', anns)
    expect(await makeProof(db, deps, 'ann', issue(0, files), asked, OPEN, NOW)).toEqual({
      status: 'empty',
    })
  })

  it('keeps the PDF and a row that names the issue and the member, never the photos', async () => {
    const { files, proof } = await ready()
    expect(proof).toMatchObject({ pageCount: 2, leftOut: [] })
    expect(files.has(`print/${LEES}/${proof.orderId}.pdf`)).toBe(true)
    const [row] = await db.select().from(printOrders)
    expect(row).toMatchObject({
      id: proof.orderId,
      familyId: LEES,
      issueId: '2026-11',
      userId: 'ann',
      recipientId: 'rose',
      householdId: null,
      status: 'proof',
      pageCount: 2,
      provider: 'lob',
      addressKey: null,
      providerId: null,
    })
    // A proof is not something posted.
    expect(await listOrders(db, 'ann', LEES, '2026-11')).toEqual([])
  })

  it('replaces the last proof of one household’s copy, file and row', async () => {
    const { files, deps, gazette, proof } = await ready()
    const again = await makeProof(db, deps, 'ann', gazette, request(gazette), OPEN, NOW)
    if (again.status !== 'made') throw new Error(again.status)
    expect(files.has(`print/${LEES}/${proof.orderId}.pdf`)).toBe(false)
    expect(files.has(`print/${LEES}/${again.proof.orderId}.pdf`)).toBe(true)
    expect((await db.select().from(printOrders)).map((row) => row.id)).toEqual([
      again.proof.orderId,
    ])
  })

  it('says which photos did not fit, and refuses more than the printer takes', async () => {
    const { files, deps } = await ready()
    const big = issue(30, files)
    const made = await makeProof(db, deps, 'ann', big, request(big), OPEN, NOW)
    if (made.status !== 'made') throw new Error(made.status)
    expect(made.proof.pageCount).toBe(4)
    expect(made.proof.leftOut.length).toBeGreaterThan(0)

    files.set(`room/${LEES}/${photoId(0)}.jpg`, new Uint8Array(PRINT_PHOTO_BYTES_MAX + 1))
    expect(await makeProof(db, deps, 'ann', big, request(big), OPEN, NOW)).toEqual({
      status: 'too-large',
    })
  })

  it('never keeps a PDF whose pages are not the ones planned', async () => {
    const { deps, gazette, files } = await ready()
    const before = files.size
    const wrong = { ...deps, render: async () => new TextEncoder().encode('<</Type /Page>>') }
    await expect(makeProof(db, wrong, 'ann', gazette, request(gazette), OPEN, NOW)).rejects.toThrow(
      'gazette_page_mismatch',
    )
    expect(files.size).toBe(before)
  })
})

describe('posting it', () => {
  it('posts to the member’s own address, once, records where it is and drops the proof', async () => {
    const { provider, jobs, files, deps, proof } = await ready()
    const post = () => postProof(db, sinkOf(provider, deps), 'ann', LEES, proof.orderId, NOW)
    const results = await Promise.all([post(), post()])
    expect(results.map((result) => result.status).toSorted()).toEqual(['in-hand', 'posted'])
    expect(await post()).toEqual({ status: 'gone' })

    expect(jobs).toHaveLength(1)
    expect(jobs[0]).toMatchObject({ to: rose, from: anns, description: 'Gazette 2026-11' })
    expect(jobs[0]!.idempotencyKey).toMatch(/^gazette-2026-11-[0-9a-f]{64}-0$/)
    expect(files.has(`print/${LEES}/${proof.orderId}.pdf`)).toBe(false)
    const orders = await listOrders(db, 'ann', LEES, '2026-11', NAMES)
    expect(orders).toEqual([
      {
        id: proof.orderId,
        status: 'printing',
        live: false,
        pageCount: 2,
        recipientId: 'rose',
        recipientName: 'Gran',
        sentAt: NOW.toISOString(),
        stoppableUntil: LATER.toISOString(),
        expectedOn: '2026-12-14',
        postedAt: null,
      },
    ])
    // What the poster is shown names Gran and holds nothing of her address.
    expect(JSON.stringify(orders)).not.toContain(rose.line1)
    expect(await listOrders(db, 'bob', LEES, '2026-11')).toEqual([])
    const used = await db.select({ usedAt: printAddresses.usedAt }).from(printAddresses)
    expect(used).toEqual([{ usedAt: NOW }, { usedAt: NOW }])
  })

  it('goes to the address the member has when it is posted, after they change it', async () => {
    const { provider, jobs, deps, proof } = await ready()
    const moved = { ...rose, line1: '7 Lake Rd', city: 'Columbus', state: 'OH', zip: '43215' }
    await saveOwnAddress(db, provider, 'rose', moved)
    expect(await postProof(db, sinkOf(provider, deps), 'ann', LEES, proof.orderId, NOW)).toEqual({
      status: 'posted',
    })
    expect(jobs[0]!.to).toMatchObject(moved)
  })

  it('posts an issue to a member once, whoever asks, even after they move', async () => {
    const { provider, jobs, deps, gazette, proof } = await ready()
    // Bob made his own proof for Gran before Ann posted hers.
    await saveOwnAddress(db, provider, 'bob', anns)
    const his = await makeProof(db, deps, 'bob', gazette, request(gazette), OPEN, NOW)
    if (his.status !== 'made') throw new Error(his.status)

    const sink = sinkOf(provider, deps)
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({ status: 'posted' })
    expect(await postProof(db, sink, 'bob', LEES, his.proof.orderId, NOW)).toEqual({
      status: 'already',
    })
    expect(jobs).toHaveLength(1)
    // And no new proof for it either, at her old address or a new one.
    expect(await makeProof(db, deps, 'ann', gazette, request(gazette), OPEN, NOW)).toEqual({
      status: 'already',
    })
    await saveOwnAddress(db, provider, 'rose', { ...rose, line1: '7 Lake Rd' })
    expect(await makeProof(db, deps, 'ann', gazette, request(gazette), OPEN, NOW)).toEqual({
      status: 'already',
    })
    // Another month to her is another gazette.
    const december = { ...gazette, id: '2026-12' }
    const next = await makeProof(db, deps, 'ann', december, request(december), OPEN, JANUARY)
    expect(next.status).toBe('made')
  })

  it('posts an issue to as many households as the family may, and no more', async () => {
    const { provider, jobs, deps, gazette, proof } = await ready()
    const sink = sinkOf(provider, deps, 2)
    const allowance = { limit: 2, recipients: OPEN.recipients }
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({ status: 'posted' })

    // Bob, posted by Bob: the second place.
    await saveOwnAddress(db, provider, 'bob', { ...rose, line1: '9 Elm St' })
    const second = await makeProof(
      db,
      deps,
      'bob',
      gazette,
      request(gazette, 'bob'),
      allowance,
      NOW,
    )
    if (second.status !== 'made') throw new Error(second.status)
    // With one place left, a proof for Ann herself can still be made.
    const third = await makeProof(db, deps, 'ann', gazette, request(gazette, 'ann'), allowance, NOW)
    if (third.status !== 'made') throw new Error(third.status)
    expect(await postProof(db, sink, 'bob', LEES, second.proof.orderId, NOW)).toEqual({
      status: 'posted',
    })
    expect(await postProof(db, sink, 'ann', LEES, third.proof.orderId, NOW)).toEqual({
      status: 'limit',
    })
    expect(
      await makeProof(db, deps, 'ann', gazette, request(gazette, 'ann'), allowance, NOW),
    ).toEqual({ status: 'limit' })
    expect(jobs).toHaveLength(2)

    // A stopped copy gives its place back, and another month has its own.
    await stopOrder(db, provider, 'bob', LEES, second.proof.orderId, NOW)
    expect(await postProof(db, sink, 'ann', LEES, third.proof.orderId, NOW)).toEqual({
      status: 'posted',
    })
    const december = { ...gazette, id: '2026-12' }
    const later = await makeProof(db, deps, 'ann', december, request(december), allowance, JANUARY)
    expect(later.status).toBe('made')
  })

  it('goes back to a proof when the printer fails, and tries again under the same key', async () => {
    const { provider, jobs, state, files, deps, proof } = await ready()
    const sink = sinkOf(provider, deps)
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
    const { provider, jobs, state, deps, gazette, proof } = await ready()
    const stones = { ...gazette, family: { ...gazette.family, id: STONES, name: 'The Stones' } }
    // Gran in another family is another household, at the same address.
    const second = await makeProof(db, deps, 'ann', stones, request(stones), OPEN, NOW)
    if (second.status !== 'made') throw new Error(second.status)
    // A proof in one room leaves the other room's proof where it was.
    const proofs = await db.select().from(printOrders).where(eq(printOrders.status, 'proof'))
    expect(proofs.map((row) => row.familyId).sort()).toEqual([LEES, STONES])

    const post = (familyId: string, orderId: string) =>
      postProof(db, sinkOf(provider, deps), 'ann', familyId, orderId, NOW)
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
      ['Rose Lee', 'Ann Lee'],
      ['Rose Lee', 'Ann Lee'],
    ])
    expect(new Set(jobs.map((job) => job.idempotencyKey)).size).toBe(2)
    expect(
      (await listOrders(db, 'ann', LEES, '2026-11')).map((order) => order.recipientId),
    ).toEqual(['rose'])
    expect(await listOrders(db, 'ann', STONES, '2026-11')).toHaveLength(1)
  })

  it('posts to the households chosen and no other, each its own copy', async () => {
    const { provider, jobs, files, deps, gazette, proof } = await ready()
    const bobs = { ...rose, name: 'Bob Lee', line1: '9 Elm St' }
    await saveOwnAddress(db, provider, 'bob', bobs)
    const words = { ...request(gazette, 'bob'), greeting: 'Dear Bob, here is November.' }
    const second = await makeProof(db, deps, 'ann', gazette, words, OPEN, NOW)
    if (second.status !== 'made') throw new Error(second.status)
    // Ann's own copy is proofed too, and then not posted.
    const third = await makeProof(db, deps, 'ann', gazette, request(gazette, 'ann'), OPEN, NOW)
    if (third.status !== 'made') throw new Error(third.status)
    // A proof for one household leaves the others' where they are.
    for (const made of [proof, second.proof, third.proof]) {
      expect(files.has(`print/${LEES}/${made.orderId}.pdf`)).toBe(true)
    }
    expect(await recipientsPosted(db, LEES, '2026-11')).toEqual([])

    const sink = sinkOf(provider, deps)
    for (const { orderId } of [proof, second.proof]) {
      expect(await postProof(db, sink, 'ann', LEES, orderId, NOW)).toEqual({ status: 'posted' })
    }
    expect(jobs.map((job) => job.to)).toMatchObject([rose, bobs])
    // Whoever in the family asks is told who has had it, and not by whom.
    expect((await recipientsPosted(db, LEES, '2026-11')).toSorted()).toEqual(['bob', 'rose'])
    expect(await recipientsPosted(db, STONES, '2026-11')).toEqual([])

    // A stopped copy may go again.
    await stopOrder(db, provider, 'ann', LEES, second.proof.orderId, NOW)
    expect(await recipientsPosted(db, LEES, '2026-11')).toEqual(['rose'])
  })

  it('posts to the rest when one household has no address', async () => {
    const { provider, jobs, deps, gazette, proof } = await ready()
    expect(await makeProof(db, deps, 'ann', gazette, request(gazette, 'bob'), OPEN, NOW)).toEqual({
      status: 'no-address',
    })
    expect(await postProof(db, sinkOf(provider, deps), 'ann', LEES, proof.orderId, NOW)).toEqual({
      status: 'posted',
    })
    expect(jobs).toHaveLength(1)
  })

  it('posts to nobody whose address was removed, or who is no longer paid for', async () => {
    const { provider, jobs, deps, proof } = await ready()
    expect(
      await postProof(db, sinkOf(provider, deps, 12, ['bob']), 'ann', LEES, proof.orderId, NOW),
    ).toEqual({ status: 'not-recipient' })
    const row = (await findAddress(db, 'rose'))!
    await removeAddress(db, 'rose', row.id)
    const sink = sinkOf(provider, deps)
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
    const { provider, jobs, deps, gazette } = await ready()
    const december = { ...gazette, id: '2026-12' }
    const one = { limit: 1, recipients: OPEN.recipients }
    const made = await makeProof(db, deps, 'ann', december, request(december), one, NOW)
    if (made.status !== 'made') throw new Error(made.status)
    expect(
      await postProof(db, sinkOf(provider, deps, 1), 'ann', LEES, made.proof.orderId, NOW),
    ).toEqual({ status: 'posted' })
    expect(jobs[0]!.description).toBe('Gazette 2026-12')
  })

  it('posts last month', async () => {
    const { provider, jobs, deps, gazette, proof } = await ready()
    expect(gazette.id).toBe(postableGazetteIds(NOW)[1])
    expect(await postProof(db, sinkOf(provider, deps, 1), 'ann', LEES, proof.orderId, NOW)).toEqual(
      { status: 'posted' },
    )
    expect(jobs[0]!.description).toBe('Gazette 2026-11')
  })

  it('refuses a month two back, to a paying family and to an admin alike', async () => {
    const { provider, jobs, deps, gazette, proof } = await ready()
    const october = { ...gazette, id: '2026-10' }
    for (const limit of [1, PRINT_HOUSEHOLDS_OPEN]) {
      const allowance = { limit, recipients: OPEN.recipients }
      expect(await makeProof(db, deps, 'ann', october, request(october), allowance, NOW)).toEqual({
        status: 'too-old',
      })
    }
    expect(await db.$count(printOrders, eq(printOrders.issueId, '2026-10'))).toBe(0)

    // A proof of November is still good in December, and too old in January.
    const sink = sinkOf(provider, deps, PRINT_HOUSEHOLDS_OPEN)
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, JANUARY)).toEqual({
      status: 'too-old',
    })
    expect(jobs).toHaveLength(0)
    expect(await listOrders(db, 'ann', LEES, '2026-11')).toEqual([])
  })

  it('posts each of the two to a member once, and not a second copy of either', async () => {
    const { provider, jobs, deps, gazette, proof } = await ready()
    const december = { ...gazette, id: '2026-12' }
    const one = { limit: 1, recipients: OPEN.recipients }
    const sink = sinkOf(provider, deps, 1)
    const early = await makeProof(db, deps, 'ann', december, request(december), one, NOW)
    if (early.status !== 'made') throw new Error(early.status)
    expect(await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)).toEqual({ status: 'posted' })
    expect(await postProof(db, sink, 'ann', LEES, early.proof.orderId, NOW)).toEqual({
      status: 'posted',
    })
    expect(jobs.map((job) => job.description)).toEqual(['Gazette 2026-11', 'Gazette 2026-12'])

    // Photos added later in December do not earn Gran a second copy.
    for (const issue of [gazette, december]) {
      expect(await makeProof(db, deps, 'ann', issue, request(issue), one, NOW)).toEqual({
        status: 'already',
      })
    }
    expect(await makeProof(db, deps, 'ann', december, request(december), one, JANUARY)).toEqual({
      status: 'already',
    })
    expect(jobs).toHaveLength(2)
  })
})

describe('after it is posted', () => {
  it('stops a copy in time, and the issue may then be posted there again', async () => {
    const { provider, jobs, state, deps, gazette, proof } = await ready()
    const sink = sinkOf(provider, deps)
    await postProof(db, sink, 'ann', LEES, proof.orderId, NOW)
    expect(await stopOrder(db, provider, 'bob', LEES, proof.orderId, NOW)).toBe('gone')
    expect(await stopOrder(db, provider, 'ann', LEES, proof.orderId, NOW)).toBe('stopped')
    expect(await stopOrder(db, provider, 'ann', LEES, proof.orderId, NOW)).toBe('gone')

    const again = await makeProof(db, deps, 'ann', gazette, request(gazette), OPEN, NOW)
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
    await postProof(db, sinkOf(provider, deps), 'ann', LEES, proof.orderId, NOW)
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

  it('keeps what was posted when the member removes their address or leaves, without a name', async () => {
    const { provider, deps, proof } = await ready()
    await postProof(db, sinkOf(provider, deps), 'ann', LEES, proof.orderId, NOW)
    await removeAddress(db, 'rose', (await findAddress(db, 'rose'))!.id)
    expect((await listOrders(db, 'ann', LEES, '2026-11', NAMES))[0]).toMatchObject({
      status: 'printing',
      recipientId: 'rose',
      recipientName: 'Gran',
    })
    // Gone from the family: posted still, named no more.
    expect((await listOrders(db, 'ann', LEES, '2026-11', new Map()))[0]).toMatchObject({
      status: 'printing',
      recipientName: null,
    })
  })
})
