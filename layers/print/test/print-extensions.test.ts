// What print keeps and for how long: an account's deletion and export, and
// the nightly sweep of old proofs and unused addresses.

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

import {
  PRINT_ADDRESS_DAYS,
  PRINT_PROOF_HOURS,
  registerPrintExtensions,
} from '../server/utils/print-extensions'

const db = drizzle(env.DB, { schema })
const { printAddresses, printOrders } = schema

const LEES = 'aaaaaaaa-0000-4000-8000-000000000001'
const NOW = Date.UTC(2026, 11, 5, 16)
const HOUR = 3_600_000
const DAY = 24 * HOUR

const address = (id: string, userId: string, kind: 'household' | 'return', more = {}) => ({
  id,
  userId,
  kind,
  familyId: kind === 'household' ? LEES : null,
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
  householdId: 'home',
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
  removed.length = 0
  clearExtensionsForTest()
  registerPrintExtensions({ remove: async (keys) => void removed.push(...keys) })
})

describe('deleting an account', () => {
  it('takes the addresses and unposted proofs, and leaves a posted gazette without a name', async () => {
    await db
      .insert(printAddresses)
      .values([
        address('home', 'ann', 'household'),
        address('mine', 'ann', 'return'),
        address('bobs', 'bob', 'return'),
      ])
    await db
      .insert(printOrders)
      .values([
        order('draft', 'ann', 'proof'),
        order('sent', 'ann', 'printing'),
        order('his', 'bob', 'proof', { householdId: null }),
      ])

    const contributor = getAccountContributors().find((entry) => entry.key === 'print')!
    expect(await contributor.countForDeletion!(db, 'ann')).toBe(2)
    expect(await contributor.exportSection!(db, 'ann')).toEqual({
      addresses: [
        expect.objectContaining({ kind: 'household', familyId: LEES, line1: '2418 N Burling St' }),
        expect.objectContaining({ kind: 'return', familyId: null }),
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
    })

    await contributor.beforeDeletion!(db, 'ann')
    expect(removed).toEqual([`print/${LEES}/draft.pdf`])
    const statements = contributor.deletionStatements!(db, 'ann') as BatchItem<'sqlite'>[]
    await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])

    expect((await db.select().from(printAddresses)).map((row) => row.id)).toEqual(['bobs'])
    const left = await db.select().from(printOrders).orderBy(printOrders.id)
    expect(left).toMatchObject([
      { id: 'his', userId: 'bob', status: 'proof' },
      { id: 'sent', userId: null, householdId: null, status: 'printing', addressKey: 'key-sent' },
    ])
  })
})

describe('the nightly sweep', () => {
  it('drops a proof after a day and an address ninety days after it was last used', async () => {
    const proofAge = new Date(NOW - (PRINT_PROOF_HOURS + 1) * HOUR)
    const long = new Date(NOW - (PRINT_ADDRESS_DAYS + 1) * DAY)
    const recent = new Date(NOW - (PRINT_ADDRESS_DAYS - 1) * DAY)
    await db
      .insert(printAddresses)
      .values([
        address('stale', 'ann', 'household', { usedAt: long }),
        address('never', 'ann', 'household', { updatedAt: long, createdAt: long }),
        address('used', 'ann', 'household', { usedAt: recent, updatedAt: long, createdAt: long }),
        address('new', 'ann', 'return'),
      ])
    await db
      .insert(printOrders)
      .values([
        order('old-proof', 'ann', 'proof', { updatedAt: proofAge }),
        order('stuck', 'ann', 'sending', { updatedAt: proofAge }),
        order('new-proof', 'ann', 'proof', { updatedAt: new Date(NOW - HOUR) }),
        order('sent', 'ann', 'printing', { updatedAt: proofAge, householdId: 'stale' }),
      ])

    const sweep = getPurgeContributors().find((entry) => entry.key === 'printPurged')!
    expect(await sweep.run(db, { now: NOW })).toEqual({ count: 4, truncated: false })

    expect(removed.toSorted()).toEqual([`print/${LEES}/old-proof.pdf`, `print/${LEES}/stuck.pdf`])
    const addresses = await db.select().from(printAddresses).orderBy(printAddresses.id)
    expect(addresses.map((row) => row.id)).toEqual(['new', 'used'])
    const orders = await db.select().from(printOrders).orderBy(printOrders.id)
    expect(orders).toMatchObject([
      { id: 'new-proof', status: 'proof' },
      { id: 'sent', status: 'printing', householdId: null },
    ])
    expect(await sweep.run(db, { now: NOW })).toEqual({ count: 0, truncated: false })
  })
})
