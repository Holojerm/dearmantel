// One page that posts a month's gazette for every room, in Chromium: two
// rooms, each posted to Ann herself at her one address, a proof of each, and
// one step for both. A room whose hand-off fails says so by name while the other
// goes, a second try posts nothing twice, and a room already posted is left
// alone. There is no renderer or printer here, so the two routes that reach
// them are stood in for at the browser, writing the rows the server would;
// everything the page reads back comes from the real routes. `makeProof` and
// `postProof` themselves are covered in print-orders.test.ts.

import type { Page } from '@playwright/test'

import { expect, test } from '../../../../test/e2e/fixtures'
import { scanPage } from '../../../../test/lib/axe'

import { makePair, open, reload } from '../../../letters/test/e2e/helpers'

import { addPhoto, read, standInAnswer, typeAddress, write } from './helpers'

type Answer = 'posted' | 'refused' | 'answer-lost'
const UNREACHABLE = 'The printer could not be reached. Nothing was posted. Try again.'

/** Stands in for the renderer and the printer. Returns what was asked of them. */
async function standIn(page: Page, userId: string, answers: Record<string, Answer[]>) {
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
      // One proof at a time per issue: making another replaces the last.
      write(
        "DELETE FROM print_orders WHERE user_id = ? AND family_id = ? AND issue_id = ? AND status = 'proof'",
        [userId, familyId!, issueId!],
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
      return { json: { orderId, pageCount: 2, leftOut: [] } }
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

async function openProof(page: Page, room: string) {
  const popup = page.waitForEvent('popup')
  await page.getByRole('link', { name: `Open the proof for ${room}` }).click()
  await (await popup).close()
}

test('a month for every room: a proof each, one step for all, and a failure that holds up nobody', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000)
  const { ann, close } = await makePair(browser, baseURL!)
  const NORTH = 'The Northsiders'
  const SOUTH = 'The Southsiders'

  await ann.getByLabel('Start a family').fill(NORTH)
  await ann.getByRole('button', { name: 'Start the family' }).click()
  await ann.waitForURL(/\/family\/[0-9a-f-]{36}$/)
  const north = new URL(ann.url()).pathname.split('/').pop()!
  await open(ann, '/rooms?all')
  await ann.getByLabel("The family's name").fill(SOUTH)
  await ann.getByRole('button', { name: 'Start the family' }).click()
  await ann.waitForURL(
    (url) => /\/family\/[0-9a-f-]{36}$/.test(url.pathname) && !url.pathname.endsWith(north),
  )
  const south = new URL(ann.url()).pathname.split('/').pop()!
  // One upload for both rooms, dated now: this month's gazette, as it stands.
  expect(await addPhoto(ann, north, [{ id: south, name: SOUTH }])).toEqual([201, 201])

  const session = (await (await ann.request.get('/api/_auth/session')).json()) as {
    user: { email: string }
  }
  const [{ id: userId }] = read<{ id: string }>('SELECT id FROM users WHERE email = ?', [
    session.user.email,
  ]) as [{ id: string }]
  const link = ann.getByRole('link', { name: 'Post the gazette of every room on one page' })

  // Before she may post, the list of rooms offers nothing and the page says so.
  const asked = ann.waitForResponse((response) => response.url().endsWith('/api/print/rooms'))
  await open(ann, '/rooms?all')
  expect(((await (await asked).json()) as { rooms: unknown[] }).rooms).toEqual([])
  await expect(link).toHaveCount(0)
  await open(ann, '/rooms/post')
  await expect(ann.getByText('Posting a gazette on paper is not open to you yet.')).toBeVisible()
  write("UPDATE users SET role = 'admin' WHERE email = ?", [session.user.email])

  await open(ann, '/rooms?all')
  await link.click()
  await ann.waitForURL('**/rooms/post')
  await expect(ann.getByRole('heading', { name: /^Post the gazettes, / })).toBeVisible()
  await expect(ann.getByText('The printer is in test mode.')).toBeVisible()
  await expect(
    ann.getByText('photos added later this month will not be in this copy'),
  ).toBeVisible()
  await expect(ann.getByText('only they see their address.')).toBeVisible()

  const room = (name: string) => ann.getByRole('region', { name: `The room of ${name}` })
  const steps = ann.getByRole('region', { name: 'Read the proofs, then post them' })
  const row = (name: string) => steps.getByRole('listitem').filter({ hasText: `${name}.` })
  const makeProofs = steps.getByRole('button', { name: 'Make the proofs' })
  const postAll = steps.getByRole('button', { name: /^Print and post \d gazettes?$/ })

  // Each room starts the quick way, every photo in, and nothing can be
  // proofed without an address.
  for (const name of [NORTH, SOUTH]) {
    await expect(room(name).getByRole('radio', { name: /^Quickly/ })).toBeChecked()
    await expect(room(name).getByRole('checkbox', { name: /^Print it/ })).toHaveCount(0)
    await expect(row(name)).toContainText('Nobody it can go to has an address on file yet.')
  }
  await expect(makeProofs).toBeDisabled()

  // Her own address, once for both: on each envelope, and where each goes.
  const sender = ann.getByRole('region', { name: 'Your address, on the envelope' })
  await typeAddress(ann, sender, ['Your name', 'Ann Tester'])
  await sender.getByRole('button', { name: 'Save your address' }).click()
  for (const name of [NORTH, SOUTH]) {
    const who = room(name).getByRole('group', { name: 'Who it goes to' })
    await expect(who.getByRole('radio', { name: /Ann Tester/ })).toBeChecked()
    await expect(who.getByText('address on file, Illinois')).toBeVisible()
    await expect(row(name)).toContainText('Ready for its proof.')
  }

  // A room taken out is left alone, and can be put back.
  const include = room(SOUTH).getByRole('checkbox', { name: "Post this room's gazette" })
  await include.uncheck()
  await expect(row(SOUTH)).toContainText('Left out this time.')
  await include.check()
  await expect(row(SOUTH)).toContainText('Ready for its proof.')

  expect(await scanPage(ann)).toEqual([])
  await ann.setViewportSize({ width: 375, height: 812 })
  const { scrollWidth, clientWidth } = await ann.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }))
  expect(scrollWidth).toBe(clientWidth)
  await ann.setViewportSize({ width: 1280, height: 900 })

  // The printer takes the first room, cannot be reached for the second, twice.
  const printer = await standIn(ann, userId, { [south]: ['refused', 'refused', 'answer-lost'] })
  await makeProofs.click()
  await expect(row(NORTH)).toContainText('The proof is ready: 2 pages for Ann Tester.')
  await expect(row(SOUTH)).toContainText('The proof is ready: 2 pages for Ann Tester.')
  expect(printer.proofs).toEqual([north, south])

  // Only a room whose proof was opened goes, and the step says which stay.
  await expect(postAll).toBeDisabled()
  await openProof(ann, NORTH)
  await expect(row(NORTH)).toContainText('Proof opened: 2 pages for Ann Tester.')
  await ann.getByRole('button', { name: 'Print and post 1 gazette' }).click()
  const dialog = ann.getByRole('dialog', { name: 'Print and post these gazettes' })
  await expect(dialog.getByText(`its proof has not been opened: ${SOUTH}.`)).toBeVisible()
  await expect(dialog.getByText('Lob, a printing company in the United States')).toBeVisible()
  await expect(dialog.getByText('The printer is in test mode')).toBeVisible()
  // Scan the dialog at rest: faded in, and with the pointer off the button it
  // may have opened under, which would be measured in its hover colour.
  await ann.mouse.move(0, 0)
  await ann.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished)),
  )
  expect(await scanPage(ann)).toEqual([])
  await dialog.getByRole('button', { name: 'Not yet' }).click()
  expect(printer.posts).toEqual([])

  await openProof(ann, SOUTH)
  await ann.getByRole('button', { name: 'Print and post 2 gazettes' }).click()
  await expect(dialog.getByRole('listitem').filter({ hasText: SOUTH })).toContainText(
    'to Ann Tester, address on file, Illinois',
  )
  await dialog.getByRole('button', { name: 'Print and post them' }).click()

  // The first room went. The second says why not, under its own name.
  await expect(row(NORTH)).toContainText('It has gone to the printer for Ann Tester.')
  await expect(row(SOUTH).getByText(`${SOUTH} was not posted`)).toBeVisible()
  await expect(row(SOUTH).getByText(UNREACHABLE)).toBeVisible()
  await expect(
    room(NORTH).getByText('A test copy for Ann Tester went to the printer'),
  ).toBeVisible()
  expect(printer.posts).toEqual([north, south])
  await row(SOUTH)
    .getByRole('button', { name: /^Post it again/ })
    .click()
  await expect.poll(() => printer.posts).toEqual([north, south, south])
  await expect(row(SOUTH).getByText(UNREACHABLE)).toBeVisible()
  expect(await scanPage(ann)).toEqual([])

  // Another visit: the room already posted is skipped, and the other goes on.
  await reload(ann)
  await expect(row(NORTH)).toContainText('It has gone to the printer for Ann Tester.')
  await expect(row(SOUTH)).toContainText('Ready for its proof.')
  await makeProofs.click()
  await expect(row(SOUTH)).toContainText('The proof is ready: 2 pages for Ann Tester.')
  expect(printer.proofs).toEqual([north, south, south])
  await openProof(ann, SOUTH)
  await ann.getByRole('button', { name: 'Print and post 1 gazette' }).click()
  await dialog.getByRole('button', { name: 'Print and post it' }).click()
  // The printer took it and the answer never came back: the page asks the
  // server, finds the copy, and offers no second try.
  await expect(row(SOUTH)).toContainText('It has gone to the printer for Ann Tester.')
  await expect(steps.getByRole('alert')).toHaveCount(0)
  await expect(steps.getByRole('button', { name: /again/ })).toHaveCount(0)
  await expect(makeProofs).toBeDisabled()
  await expect(postAll).toHaveCount(0)
  expect(printer.posts).toEqual([north, south, south, south])
  const copies = read<{ family_id: string; n: number }>(
    "SELECT family_id, count(*) AS n FROM print_orders WHERE user_id = ? AND status <> 'proof' GROUP BY family_id",
    [userId],
  )
  expect(copies.map((copy) => copy.n)).toEqual([1, 1])

  // Last month has nothing in either room: each says so, and nothing can be made.
  await ann.getByRole('link', { name: /^Post .+ instead$/ }).click()
  await ann.waitForURL(/\/rooms\/post\?issue=\d{4}-\d{2}$/)
  await expect(row(NORTH)).toContainText('Nothing to post.')
  await expect(row(SOUTH)).toContainText('Nothing to post.')
  await expect(makeProofs).toBeDisabled()
  expect(await scanPage(ann)).toEqual([])

  await close()
})
