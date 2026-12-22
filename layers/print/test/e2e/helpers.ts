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

/** A member's gazette, paid for and running, as Stripe's webhook would leave it. */
export function payFor(familyId: string, payerEmail: string, memberId: string) {
  const [payer] = read<{ id: string }>('SELECT id FROM users WHERE email = ?', [payerEmail])
  const ref = `sub_e2e_${crypto.randomUUID()}`
  const now = Math.floor(Date.now() / 1000)
  write(
    `INSERT INTO entitlements (id, user_id, billing_ref, status, current_period_end, created_at, updated_at)
     VALUES (?, ?, ?, 'active', ?, ?, ?)`,
    [crypto.randomUUID(), payer!.id, ref, now + 30 * 86_400, now, now],
  )
  write(
    `INSERT INTO room_gazette_households (id, family_id, paid_by, for_user, billing_ref,
       recipient, line1, city, postal_code, country, created_at)
     VALUES (?, ?, ?, ?, ?, '', '', '', '', '', ?)`,
    [crypto.randomUUID(), familyId, payer!.id, memberId, ref, now],
  )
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

export type PrinterAnswer = 'posted' | 'refused' | 'answer-lost'
export const UNREACHABLE = 'The printer could not be reached. Nothing was posted. Try again.'

/** Stands in for the renderer and the printer. Returns what was asked of them. */
export async function standInPrinter(
  page: Page,
  userId: string,
  answers: Record<string, PrinterAnswer[]> = {},
) {
  const asked = { proofs: [] as string[], posts: [] as string[] }
  const now = () => Math.floor(Date.now() / 1000)

  await page.route('**/api/print/*/gazette/*/proof', (route) =>
    standInAnswer(route, () => {
      const [, familyId, issueId] = /print\/([^/]+)\/gazette\/([^/]+)\/proof/.exec(
        route.request().url(),
      )!
      const { recipientId } = route.request().postDataJSON() as { recipientId: string }
      const orderId = crypto.randomUUID()
      asked.proofs.push(familyId!)
      // One proof at a time for each household: making another replaces its last.
      write(
        "DELETE FROM print_orders WHERE user_id = ? AND family_id = ? AND issue_id = ? AND recipient_id = ? AND status = 'proof'",
        [userId, familyId!, issueId!, recipientId],
      )
      write(
        `INSERT INTO print_orders (id, family_id, issue_id, user_id, recipient_id, proof_key,
           page_count, status, provider, live, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 2, 'proof', 'lob', 0, ?, ?)`,
        [
          orderId,
          familyId!,
          issueId!,
          userId,
          recipientId,
          `print/e2e/${orderId}.pdf`,
          now(),
          now(),
        ],
      )
      return { json: { orderId, pageCount: 2, leftOut: [], asks: [] } }
    }),
  )

  await page.route('**/api/print/*/orders/*/post', (route) =>
    standInAnswer(route, () => {
      const [, familyId, orderId] = /print\/([^/]+)\/orders\/([^/]+)\/post/.exec(
        route.request().url(),
      )!
      asked.posts.push(familyId!)
      const answer = answers[familyId!]?.shift() ?? 'posted'
      if (answer !== 'refused') {
        // The claim a hand-off makes: a proof becomes a copy with the printer, once.
        write(
          `UPDATE print_orders SET status = 'printing', address_key = ?, proof_key = NULL,
             sent_at = ?, updated_at = ? WHERE id = ? AND status = 'proof'`,
          [`e2e-${orderId}`, now(), now(), orderId!],
        )
      }
      if (answer === 'posted') return { json: { posted: true } }
      return { status: 502, json: { statusCode: 502, message: UNREACHABLE } }
    }),
  )
  return asked
}

export async function openProof(page: Page, copy: string) {
  const popup = page.waitForEvent('popup')
  await page.getByRole('link', { name: `Open the proof: ${copy}` }).click()
  await (await popup).close()
}
