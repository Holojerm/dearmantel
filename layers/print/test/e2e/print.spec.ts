// Posting a gazette, in Chromium, as far as a browser can go without a
// printer: a member who may post finds the page from last month's gazette,
// sees every photo chosen, types where it goes and where it comes from, and
// is told plainly when the proof cannot be made. The proof and the hand-off
// are covered against stand-ins in print-orders.test.ts.

import { DatabaseSync } from 'node:sqlite'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Locator, Page } from '@playwright/test'

import { expect, test } from '../../../../test/e2e/fixtures'
import { scanPage } from '../../../../test/lib/axe'

import { makePair, open } from '../../../letters/test/e2e/helpers'

const DB_PATH = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../.data/db/sqlite.db')

// A 1 × 1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

// One statement on its own connection: the dev server has the file open too.
function write(sql: string, values: (string | number)[]) {
  const db = new DatabaseSync(DB_PATH)
  try {
    db.exec('PRAGMA busy_timeout = 5000')
    db.prepare(sql).run(...values)
  } finally {
    db.close()
  }
}

async function typeAddress(page: Page, form: Locator, name: [label: string, value: string]) {
  await form.getByLabel(name[0]).fill(name[1])
  await form.getByLabel('Street address').fill('2418 N Burling St')
  await form.getByLabel('City').fill('Chicago')
  await form.getByLabel('State').click()
  await page.getByRole('option', { name: 'Illinois' }).click()
  await form.getByLabel('ZIP code').fill('60614')
}

test('a gazette on paper: found, curated by default, addressed, and honest without a printer', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const { ann, close } = await makePair(browser, baseURL!)

  await ann.getByLabel('Start a family').fill('The Posters')
  await ann.getByRole('button', { name: 'Start the family' }).click()
  await ann.waitForURL(/\/family\/[0-9a-f-]{36}$/)
  const familyId = new URL(ann.url()).pathname.split('/').pop()!
  await open(ann, `/room/${familyId}`)
  const uploaded = ann.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/room/${familyId}/photos`) &&
      response.request().method() === 'POST',
  )
  await ann
    .getByLabel('Choose photos to add')
    .setInputFiles({ name: 'plums.png', mimeType: 'image/png', buffer: PNG })
  expect((await uploaded).status()).toBe(201)

  // A gazette is of a finished month, so the photo is moved into last month.
  // And until billing decides who may post, it is the app's admins.
  const now = new Date()
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 15))
  const issueId = lastMonth.toISOString().slice(0, 7)
  const session = (await (await ann.request.get('/api/_auth/session')).json()) as {
    user: { email: string }
  }

  write('UPDATE room_photos SET created_at = ? WHERE family_id = ?', [
    Math.floor(lastMonth.getTime() / 1000),
    familyId,
  ])

  // Before she may: no link on the gazette, and no address is taken.
  await open(ann, `/room/${familyId}/gazette/${issueId}`)
  await expect(ann.getByRole('heading', { name: 'Gazette' })).toBeVisible()
  await expect(ann.getByRole('link', { name: 'Post this gazette on paper' })).toHaveCount(0)
  const refused = await ann.request.post(`/api/print/${familyId}/households`, {
    data: { name: 'Rose', line1: '1 Elm St', city: 'Chicago', state: 'IL', zip: '60614' },
    headers: { 'x-requested-with': 'fetch' },
  })
  expect(refused.status()).toBe(403)
  write("UPDATE users SET role = 'admin' WHERE email = ?", [session.user.email])

  await open(ann, `/room/${familyId}/gazette/${issueId}`)
  await ann.getByRole('link', { name: 'Post this gazette on paper' }).click()
  await ann.waitForURL(`**/room/${familyId}/post/${issueId}`)
  await expect(ann.getByRole('heading', { name: /^Post the gazette, / })).toBeVisible()
  await expect(ann.getByText('The printer is in test mode.')).toBeVisible()
  await expect(ann.getByText('Only you see the addresses you type here.')).toBeVisible()

  // Doing nothing is a choice: the one photo is in, and leads.
  await expect(ann.getByRole('checkbox', { name: 'Print it' })).toBeChecked()
  await expect(ann.getByText('Leads the front page')).toBeVisible()
  await expect(ann.getByRole('button', { name: 'Make the proof' })).toBeDisabled()

  const household = ann.getByRole('region', { name: 'Where it goes' })
  await typeAddress(ann, household, ['Who it is for', 'Rose Tester'])
  await household.getByRole('button', { name: 'Save the household' }).click()
  await expect(household.getByRole('radio', { name: /Rose Tester/ })).toBeChecked()

  const sender = ann.getByRole('region', { name: 'Your return address' })
  await expect(sender.getByText("we will not put a company's address")).toBeVisible()
  await typeAddress(ann, sender, ['Your name', 'Ann Tester'])
  await sender.getByRole('button', { name: 'Save your return address' }).click()
  await expect(sender.getByRole('button', { name: 'Change your return address' })).toBeVisible()

  expect(await scanPage(ann)).toEqual([])
  await ann.setViewportSize({ width: 375, height: 812 })
  const { scrollWidth, clientWidth } = await ann.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth).toBe(clientWidth)

  // No renderer here: it says so, and nothing can be posted without a proof.
  await ann.getByRole('button', { name: 'Make the proof' }).click()
  await expect(ann.getByText('The proof could not be made.')).toBeVisible()
  await expect(ann.getByRole('button', { name: 'Print and post it' })).toHaveCount(0)

  // This month's and last month's go by post. The same photo two months back
  // still reads as a gazette, and says why it cannot be sent.
  const before = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 2, 15))
  const olderId = before.toISOString().slice(0, 7)
  const moveTo = (at: Date) =>
    write('UPDATE room_photos SET created_at = ? WHERE family_id = ?', [
      Math.floor(at.getTime() / 1000),
      familyId,
    ])
  moveTo(before)
  const tooOld = "Only this month's gazette and last month's can be posted on paper."
  await open(ann, `/room/${familyId}/gazette/${olderId}`)
  await expect(ann.getByText(tooOld)).toBeVisible()
  await expect(ann.getByRole('link', { name: 'Post this gazette on paper' })).toHaveCount(0)
  await open(ann, `/room/${familyId}/post/${olderId}`)
  await expect(ann.getByText('stays in the room to read.')).toBeVisible()
  await expect(ann.getByRole('button', { name: 'Make the proof' })).toHaveCount(0)
  expect(await scanPage(ann)).toEqual([])
  const late = await ann.request.post(`/api/print/${familyId}/gazette/${olderId}/proof`, {
    data: { photoIds: [], leadId: null, householdId: crypto.randomUUID(), maxPages: 4 },
    headers: { 'x-requested-with': 'fetch' },
  })
  expect(late.status()).toBe(409)

  // And this month's can go before it is over: there is no gazette to read
  // yet, so the way in is from the list of issues.
  moveTo(now)
  const thisMonth = now.toISOString().slice(0, 7)
  await open(ann, `/room/${familyId}/gazette`)
  await ann.getByRole('link', { name: "Post this month's gazette on paper" }).click()
  await ann.waitForURL(`**/room/${familyId}/post/${thisMonth}`)
  await expect(
    ann.getByText('photos added later this month will not be in this copy'),
  ).toBeVisible()
  await expect(ann.getByRole('checkbox', { name: 'Print it' })).toBeChecked()
  await expect(ann.getByRole('button', { name: 'Make the proof' })).toBeEnabled()
  expect(await scanPage(ann)).toEqual([])

  await close()
})
