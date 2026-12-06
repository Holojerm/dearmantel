// What the print specs share: the dev database (the dev server has the file
// open too, so each statement gets its own connection, and global-setup.ts puts
// it in WAL mode), a photo, an address.

import { DatabaseSync } from 'node:sqlite'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import type { Locator, Page, Route } from '@playwright/test'

import { open } from '../../../keys/test/e2e/navigation'

export const DB_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../../../.data/db/sqlite.db',
)

// A 1 × 1 PNG.
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

type Value = string | number | null

function withDb<T>(run: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(DB_PATH)
  try {
    db.exec('PRAGMA busy_timeout = 5000')
    return run(db)
  } finally {
    db.close()
  }
}

export const write = (sql: string, values: Value[]) =>
  withDb((db) => void db.prepare(sql).run(...values))

export const read = <T>(sql: string, values: Value[]) =>
  withDb((db) => db.prepare(sql).all(...values) as T[])

/**
 * Answers a request the spec stands in for. If the stand-in's own writes throw,
 * the page gets a 500 instead of a request that never ends, and the test fails
 * on the stand-in's error rather than on a page still waiting for an answer.
 */
export async function standInAnswer(
  route: Route,
  answer: () => Parameters<Route['fulfill']>[0],
): Promise<void> {
  let response: Parameters<Route['fulfill']>[0]
  try {
    response = answer()
  } catch (error) {
    await route.fulfill({ status: 500, json: { statusCode: 500, message: 'The stand-in failed.' } })
    throw error
  }
  await route.fulfill(response)
}

export const CHICAGO = { line1: '2418 N Burling St', city: 'Chicago', state: 'IL', zip: '60614' }
export const OAKLAND = { line1: '185 Berry St', city: 'Oakland', state: 'CA', zip: '94607' }

export async function typeAddress(
  page: Page,
  form: Locator,
  name: [label: string, value: string],
  where: typeof CHICAGO = CHICAGO,
  stateName = 'Illinois',
) {
  await form.getByLabel(name[0]).fill(name[1])
  await form.getByLabel('Street address').fill(where.line1)
  await form.getByLabel('City').fill(where.city)
  await form.getByLabel('State').click()
  await page.getByRole('option', { name: stateName }).click()
  await form.getByLabel('ZIP code').fill(where.zip)
}

/**
 * Adds one photo to a family's room, dated now, and returns each room's answer.
 * Someone in several rooms is asked which rooms get it: `alsoIn` are the
 * others to tick, and passing it (even empty) says the question will come.
 */
export async function addPhoto(
  page: Page,
  familyId: string,
  alsoIn?: { id: string; name: string }[],
): Promise<number[]> {
  await open(page, `/room/${familyId}`)
  const posted = [familyId, ...(alsoIn ?? []).map((room) => room.id)].map((id) =>
    page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/room/${id}/photos`) && response.request().method() === 'POST',
    ),
  )
  await page
    .getByLabel('Choose photos to add')
    .setInputFiles({ name: 'plums.png', mimeType: 'image/png', buffer: PNG })
  if (alsoIn) {
    const sheet = page.getByRole('dialog', { name: 'Add a photo' })
    for (const room of alsoIn) await sheet.getByLabel(room.name).check()
    await sheet.getByRole('button', { name: 'Add the photo' }).click()
  }
  return Promise.all(posted.map(async (response) => (await response).status()))
}
