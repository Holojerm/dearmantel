// What print keeps and for how long: an account's deletion and export, and
// the nightly sweep of old proofs and unused addresses. That sweep is the one
// rule for addresses, and it leaves the address of anyone a gazette is paid for.

import { env } from 'cloudflare:test'
import type { BatchItem } from 'drizzle-orm/batch'
import { drizzle } from 'drizzle-orm/d1'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  clearExtensionsForTest,
  getAccountContributors,
  getPurgeContributors,
} from '#server/utils/extensions'
import * as schema from '~~/server/db/schema'

import { TYPED_BY_GONE } from '../server/utils/print-addresses'
import {
  PRINT_ADDRESS_DAYS,
  PRINT_PROOF_HOURS,
  registerPrintExtensions,
} from '../server/utils/print-extensions'

const db = drizzle(env.DB, { schema })
const { printAddresses, printOrders, roomGazetteHouseholds, entitlements, users } = schema

const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
const NOW = Date.UTC(2026, 11, 5, 16)
const HOUR = 3_600_000
const DAY = 24 * HOUR

const address = (id: string, userId: string, more = {}) => ({
  id,
  userId,
  kind: 'return' as const,
  name: 'Rose Lee',
  line1: '2418 N Burling St',
  city: 'Chicago',
  state: 'IL',
  zip: '60614',
  ...more,
})
const order = (
  id: string,
  userId: string,
  status: 'proof' | 'sending' | 'printing',
  more = {},
) => ({
  id,
  familyId: LEES,
  issueId: '2026-11',
  userId,
  recipientId: 'rose',
  proofKey: status === 'printing' ? null : `print/${LEES}/${id}.pdf`,
  addressKey: status === 'proof' ? null : `key-${id}`,
  pageCount: 4,
  status,
  provider: 'lob',
  sentAt: status === 'printing' ? new Date(NOW) : null,
  ...more,
})

const removed: string[] = []
beforeEach(async () => {
  await db.delete(printOrders)
  await db.delete(printAddresses)
  await db.delete(schema.giftNotes)
  await db.delete(schema.roomPostPeople)
  await db.delete(roomGazetteHouseholds)
  await db.delete(entitlements)
  await db.delete(users)
  removed.length = 0
  clearExtensionsForTest()
  registerPrintExtensions({ remove: async (keys) => void removed.push(...keys) })
})

describe('deleting an account', () => {
  it('takes the address and unposted proofs, and leaves a posted gazette without a name', async () => {
    const long = new Date(NOW - 30 * DAY)
    await db.insert(users).values({ id: 'rose', email: 'rose@example.com', name: 'Rose' })
    await db
      .insert(printAddresses)
      .values([
        address('mine', 'ann'),
        address('roses', 'rose', { typedBy: 'ann', updatedAt: long }),
      ])
    await db
      .insert(printOrders)
      .values([
        order('draft', 'ann', 'proof'),
        order('sent', 'ann', 'printing'),
        order('his', 'bob', 'proof'),
        order('to-ann', 'bob', 'printing', { recipientId: 'ann' }),
      ])

    const contributor = getAccountContributors().find((entry) => entry.key === 'print')!
    expect(await contributor.countForDeletion!(db, 'ann')).toBe(1)
    expect(await contributor.exportSection!(db, 'ann')).toEqual({
      addresses: [
        expect.objectContaining({ kind: 'return', familyId: null, line1: '2418 N Burling St' }),
      ],
      gazettes: [
        {
          familyId: LEES,
          issue: '2026-11',
          status: 'printing',
          pages: 4,
          sentAt: new Date(NOW).toISOString(),
        },
      ],
      giftNotes: [],
    })

    await contributor.beforeDeletion!(db, 'ann')
    expect(removed).toEqual([`print/${LEES}/draft.pdf`])
    const statements = contributor.deletionStatements!(db, 'ann') as BatchItem<'sqlite'>[]
    await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])

    // The one she typed for Rose stays, without her id, and no younger for it.
    expect(await db.select().from(printAddresses)).toMatchObject([
      { id: 'roses', typedBy: TYPED_BY_GONE, updatedAt: long },
    ])
    const left = await db.select().from(printOrders).orderBy(printOrders.id)
    expect(left).toMatchObject([
      { id: 'his', userId: 'bob', status: 'proof' },
      { id: 'sent', userId: null, recipientId: 'rose', status: 'printing', addressKey: 'key-sent' },
      { id: 'to-ann', userId: 'bob', recipientId: null, status: 'printing' },
    ])
  })
})

describe('the nightly sweep', () => {
  it('drops a proof after a day, and an address ninety days after it was last used, unless a gazette is paid for its person', async () => {
    const proofAge = new Date(NOW - (PRINT_PROOF_HOURS + 1) * HOUR)
    const long = new Date(NOW - (PRINT_ADDRESS_DAYS + 1) * DAY)
    const recent = new Date(NOW - (PRINT_ADDRESS_DAYS - 1) * DAY)
    const old = { updatedAt: long, createdAt: long }
    await db.insert(printAddresses).values([
      address('stale', 'ann', { usedAt: long, ...old }),
      address('never', 'bob', old),
      address('used', 'cat', { usedAt: recent, ...old }),
      address('new', 'dan'),
      // Rose's gazette is paid for and running, and Sam's has ended.
      address('paid', 'rose', old),
      address('ended', 'sam', old),
    ])
    await db.insert(users).values({ id: 'ann', email: 'ann@example.com', name: 'Ann' })
    await db.insert(entitlements).values([
      { userId: 'ann', billingRef: 'sub_rose', status: 'active' },
      { userId: 'ann', billingRef: 'sub_sam', status: 'canceled' },
    ])
    await db.insert(roomGazetteHouseholds).values(
      [
        ['sub_rose', 'rose'],
        ['sub_sam', 'sam'],
      ].map(([billingRef, forUser]) => ({
        familyId: LEES,
        paidBy: 'ann',
        forUser,
        billingRef,
        recipient: '',
        line1: '',
        city: '',
        postalCode: '',
        country: '',
      })),
    )
    await db
      .insert(printOrders)
      .values([
        order('old-proof', 'ann', 'proof', { updatedAt: proofAge }),
        order('stuck', 'ann', 'sending', { updatedAt: proofAge }),
        order('new-proof', 'ann', 'proof', { updatedAt: new Date(NOW - HOUR) }),
        order('sent', 'ann', 'printing', { updatedAt: proofAge }),
      ])

    const sweep = getPurgeContributors().find((entry) => entry.key === 'printPurged')!
    expect(await sweep.run(db, { now: NOW })).toEqual({ count: 5, truncated: false })

    expect(removed.toSorted()).toEqual([`print/${LEES}/old-proof.pdf`, `print/${LEES}/stuck.pdf`])
    const addresses = await db.select().from(printAddresses).orderBy(printAddresses.id)
    expect(addresses.map((row) => row.id)).toEqual(['new', 'paid', 'used'])
    const orders = await db.select().from(printOrders).orderBy(printOrders.id)
    expect(orders).toMatchObject([
      { id: 'new-proof', status: 'proof' },
      { id: 'sent', status: 'printing', recipientId: 'rose' },
    ])
    expect(await sweep.run(db, { now: NOW })).toEqual({ count: 0, truncated: false })
  })
})
