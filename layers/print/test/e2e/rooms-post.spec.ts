// One page that posts a month's gazette for every room, in Chromium: two
// rooms, each posted to Ann herself at her one address, a proof of each, and
// one step for both. A room whose hand-off fails says so by name while the other
// goes, a second try posts nothing twice, and a room already posted is left
// alone. There is no renderer or printer here, so the two routes that reach
// them are stood in for at the browser, writing the rows the server would;
// everything the page reads back comes from the real routes. `makeProof` and
// `postProof` themselves are covered in print-orders.test.ts.

import { expect, test } from '../../../../test/e2e/fixtures'
import { scanPage } from '../../../../test/lib/axe'

import { makePair, open, reload } from '../../../letters/test/e2e/helpers'

import {
  addPhoto,
  openProof,
  read,
  standInPrinter,
  typeAddress,
  UNREACHABLE,
  write,
} from './helpers'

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
  await expect(ann.getByText('their state here, not their address.')).toBeVisible()

  const room = (name: string) => ann.getByRole('region', { name: `The room of ${name}` })
  const steps = ann.getByRole('region', { name: 'Read the proofs, then post them' })
  // One line a copy, under the room's name and who it is for, or one for the
  // room when nothing goes from it.
  const forAnn = (name: string) => `${name}, for Ann Tester`
  const row = (name: string) => steps.getByRole('listitem').filter({ hasText: name })
  const makeProofs = steps.getByRole('button', { name: 'Make the proofs' })
  const postAll = steps.getByRole('button', { name: /^Print and post \d cop(y|ies)$/ })

  // Every photo is in to start, and nothing can be proofed without an address.
  for (const name of [NORTH, SOUTH]) {
    await expect(room(name).getByRole('radio', { name: /^Quickly/ })).toBeChecked()
    await expect(room(name).getByText('1 photo, 2 pages on 1 sheet of paper.')).toBeVisible()
    await expect(row(name)).toContainText('Nobody it can go to has an address on file yet.')
  }
  await expect(makeProofs).toBeDisabled()

  // Her own address, once for both: on each envelope, and where each goes.
  const sender = ann.getByRole('region', { name: 'Your address, on the envelope' })
  await typeAddress(ann, sender, ['Your name', 'Ann Tester'])
  await sender.getByRole('button', { name: 'Save your address' }).click()
  for (const name of [NORTH, SOUTH]) {
    const who = room(name).getByRole('group', { name: 'Who it goes to' })
    await expect(who.getByRole('checkbox', { name: /Ann Tester/ })).toBeChecked()
    await expect(who.getByText('address on file, Illinois')).toBeVisible()
    await expect(row(name)).toContainText('Ready for its proof.')
  }

  // A room taken out is left alone, and can be put back.
  const include = room(SOUTH).getByRole('checkbox', { name: "Post this room's gazette" })
  await include.uncheck()
  await expect(row(SOUTH)).toContainText('Left out this time.')
  await include.check()
  await expect(row(SOUTH)).toContainText('Ready for its proof.')

  // So is a room where nobody is ticked.
  const tick = room(SOUTH).getByRole('checkbox', { name: /Ann Tester/ })
  await tick.uncheck()
  await expect(row(SOUTH)).toContainText('Nobody is ticked, so nothing is posted for this room.')
  await tick.check()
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
  const printer = await standInPrinter(ann, userId, {
    [south]: ['refused', 'refused', 'answer-lost'],
  })
  await makeProofs.click()
  await expect(row(NORTH)).toContainText('The proof is ready: 2 pages.')
  await expect(row(SOUTH)).toContainText('The proof is ready: 2 pages.')
  expect(printer.proofs).toEqual([north, south])

  // Only a room whose proof was opened goes, and the step says which stay.
  await expect(postAll).toBeDisabled()
  await openProof(ann, forAnn(NORTH))
  await expect(row(NORTH)).toContainText('Proof opened: 2 pages.')
  await ann.getByRole('button', { name: 'Print and post 1 copy' }).click()
  const dialog = ann.getByRole('dialog', { name: /^Print and post (this gazette|these gazettes)$/ })
  await expect(dialog.getByText(`its proof has not been opened: ${forAnn(SOUTH)}.`)).toBeVisible()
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

  await openProof(ann, forAnn(SOUTH))
  await ann.getByRole('button', { name: 'Print and post 2 copies' }).click()
  await expect(dialog.getByRole('listitem').filter({ hasText: SOUTH })).toContainText(
    'for Ann Tester, 2 pages, address on file, Illinois',
  )
  await dialog.getByRole('button', { name: 'Print and post them' }).click()

  // The first room went. The second says why not, under its own name.
  await expect(row(NORTH)).toContainText('It has gone to everyone it can go to.')
  await expect(row(SOUTH).getByText(`${forAnn(SOUTH)}: not posted`)).toBeVisible()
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
  await expect(row(NORTH)).toContainText('It has gone to everyone it can go to.')
  await expect(row(SOUTH)).toContainText('Ready for its proof.')
  await makeProofs.click()
  await expect(row(SOUTH)).toContainText('The proof is ready: 2 pages.')
  expect(printer.proofs).toEqual([north, south, south])
  await openProof(ann, forAnn(SOUTH))
  await ann.getByRole('button', { name: 'Print and post 1 copy' }).click()
  await dialog.getByRole('button', { name: 'Print and post it' }).click()
  // The printer took it and the answer never came back: the page asks the
  // server, finds the copy, and offers no second try.
  await expect(row(SOUTH)).toContainText('It has gone to everyone it can go to.')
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
