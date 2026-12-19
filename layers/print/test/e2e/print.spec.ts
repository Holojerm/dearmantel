// Posting a gazette, in Chromium, as far as a browser can go without a
// printer: a member adds an address for another who has none, sees and corrects
// it once they pay, and neither once the other has saved their own; a member who may
// post finds the page from last month's gazette, sees every photo chosen,
// sees who it goes to ticked, by name and state, adds their own address, and is
// told plainly when the proof cannot be made. Then, with the renderer and the
// printer stood in for, two households are posted to in one step. `makeProof`
// and `postProof` themselves are covered in print-orders.test.ts.

import { expect, test } from '../../../../test/e2e/fixtures'
import { scanPage } from '../../../../test/lib/axe'

import { makePair, open, reload } from '../../../letters/test/e2e/helpers'

import {
  addPhoto,
  CHICAGO,
  OAKLAND,
  openProof,
  payFor,
  read,
  standInPrinter,
  typeAddress,
  write,
} from './helpers'

test('a gazette on paper: found, quick by default, addressed, and honest without a printer', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const { ann, bob, close } = await makePair(browser, baseURL!)

  await ann.getByLabel('Start a family').fill('The Posters')
  await ann.getByRole('button', { name: 'Start the family' }).click()
  await ann.waitForURL(/\/family\/[0-9a-f-]{36}$/)
  const familyId = new URL(ann.url()).pathname.split('/').pop()!
  const bobs = (await (await bob.request.get('/api/_auth/session')).json()) as {
    user: { id: string; email: string }
  }
  await ann.getByLabel('Their email').fill(bobs.user.email)
  await ann.getByRole('button', { name: 'Send invitation' }).click()
  const link = new URL((await ann.getByTestId('family-invite-link').innerText()).trim())
  await open(bob, link.pathname)
  await bob.getByRole('button', { name: 'Accept the invitation' }).click()
  await bob.waitForURL(`**/room/${familyId}`)
  expect(await addPhoto(ann, familyId)).toEqual([201])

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

  // Before she may: no link on the gazette, and no proof is made.
  await open(ann, `/room/${familyId}/gazette/${issueId}`)
  await expect(ann.getByRole('heading', { name: 'Gazette' })).toBeVisible()
  await expect(ann.getByRole('link', { name: 'Post this gazette on paper' })).toHaveCount(0)
  const fetchy = { 'x-requested-with': 'fetch' }
  const refused = await ann.request.post(`/api/print/${familyId}/gazette/${issueId}/proof`, {
    data: { photoIds: [], leadId: null, recipientId: bobs.user.id, maxPages: 4 },
    headers: fetchy,
  })
  expect(refused.status()).toBe(403)

  // Bob has no address on file, so Ann, about to pay for his gazette, adds
  // one. Until she pays she is told the state, and cannot type over it.
  const forBob = `/api/print/${familyId}/members/${bobs.user.id}/address`
  const typeForBob = (where: typeof CHICAGO) =>
    ann.request.post(forBob, { data: { name: 'Bob Tester', ...where }, headers: fetchy })
  const added = await typeForBob({ ...CHICAGO, line1: '2481 N Burling St' })
  expect(added.status()).toBe(201)
  expect(await added.json()).toEqual({ state: 'IL' })
  expect((await typeForBob(OAKLAND)).status()).toBe(409)

  // Paying, she sees the one she typed and corrects it.
  payFor(familyId, session.user.email, bobs.user.id)
  await open(ann, `/room/${familyId}/gazette/post`)
  const paid = ann.getByRole('region', { name: 'The household you pay for' })
  await expect(paid.getByText('2481 N Burling St')).toBeVisible()
  await paid.getByRole('button', { name: 'Correct the address' }).click()
  await expect(paid.getByLabel('ZIP code')).toHaveValue(CHICAGO.zip)
  expect(await scanPage(ann)).toEqual([])
  await paid.getByLabel('Street address').fill(CHICAGO.line1)
  await paid.getByRole('button', { name: "Save Bob Tester's address" }).click()
  await expect(paid.getByText(CHICAGO.line1)).toBeVisible()

  // Bob sees it, told that it was typed for him, and moves. It is his alone now.
  await open(bob, `/room/${familyId}/gazette/post`)
  const his = bob.getByRole('region', { name: 'Your address' })
  await expect(his.getByText(CHICAGO.line1)).toBeVisible()
  await expect(his.getByRole('button', { name: 'Save it as your address' })).toBeVisible()
  expect(await scanPage(bob)).toEqual([])
  await his.getByRole('button', { name: 'Change your address' }).click()
  await typeAddress(bob, his, ['Your name', 'Bob Tester'], OAKLAND, 'California')
  await his.getByRole('button', { name: 'Save your address' }).click()
  await expect(his.getByText(OAKLAND.line1)).toBeVisible()
  await expect(his.getByText('Only you see your address.')).toBeVisible()
  expect(await scanPage(bob)).toEqual([])
  expect((await typeForBob(CHICAGO)).status()).toBe(409)
  await reload(ann)
  await expect(paid.getByText('address on file, California')).toBeVisible()
  await expect(paid.getByRole('button', { name: 'Correct the address' })).toHaveCount(0)

  write("UPDATE users SET role = 'admin' WHERE email = ?", [session.user.email])

  await open(ann, `/room/${familyId}/gazette/${issueId}`)
  await ann.getByRole('link', { name: 'Post this gazette on paper' }).click()
  await ann.waitForURL(`**/room/${familyId}/post/${issueId}`)
  await expect(ann.getByRole('heading', { name: /^Post the gazette, / })).toBeVisible()
  await expect(ann.getByText('The printer is in test mode.')).toBeVisible()
  await expect(ann.getByText('their state here, not their address.')).toBeVisible()

  // Doing nothing is a choice: the one photo is in, and leads.
  await expect(ann.getByRole('radio', { name: /^Quickly/ })).toBeChecked()
  await expect(ann.getByRole('checkbox', { name: 'Print it' })).toHaveCount(0)
  await ann.getByRole('radio', { name: /^As a fuller newsletter/ }).check()
  await expect(ann.getByRole('checkbox', { name: 'Print it' })).toBeChecked()
  await expect(ann.getByText('Leads the front page')).toBeVisible()
  await expect(ann.getByRole('button', { name: 'Make the proof' })).toBeDisabled()

  // Bob is ticked, by name and state. Ann has no address yet, so nothing goes to her.
  const goes = ann.getByRole('region', { name: 'Who it goes to' })
  await expect(goes.getByRole('checkbox', { name: /Bob/ })).toBeChecked()
  await expect(goes.getByText('address on file, California')).toBeVisible()
  await expect(goes.getByRole('checkbox', { name: /Ann/ })).toBeDisabled()

  const sender = ann.getByRole('region', { name: 'Your address, on the envelope' })
  await expect(sender.getByText("we will not put a company's address")).toBeVisible()
  await typeAddress(ann, sender, ['Your name', 'Ann Tester'], CHICAGO, 'Illinois')
  await sender.getByRole('button', { name: 'Save your address' }).click()
  await expect(sender.getByRole('button', { name: 'Change your address' })).toBeVisible()

  // With an address she is ticked too, and each of them can have words of their
  // own. Unticked, she gets no copy, and a reload does not tick her again.
  const anns = goes.getByRole('checkbox', { name: /Ann/ })
  await expect(anns).toBeChecked()
  await expect(ann.getByRole('button', { name: 'Make the proofs' })).toBeEnabled()
  const wordsFor = (name: RegExp) => ann.getByRole('region', { name })
  await expect(wordsFor(/^A few words for Ann/)).toBeVisible()
  await anns.uncheck()
  await expect(wordsFor(/^A few words for Ann/)).toHaveCount(0)
  await wordsFor(/^A few words for Bob/)
    .getByLabel('On the front page, under the masthead')
    .fill('Dear Bob, here is our month.')
  await reload(ann)
  await expect(anns).not.toBeChecked()
  await expect(goes.getByRole('checkbox', { name: /Bob/ })).toBeChecked()

  // Nothing Ann can ask for holds Bob's address, the one she typed or his new one.
  for (const route of [`/api/print/${familyId}/gazette/${issueId}`, `/api/room/${familyId}/post`]) {
    const body = await (await ann.request.get(route)).text()
    expect(body).toContain('"addressState":"CA"')
    expect(body).not.toContain(OAKLAND.line1)
    expect(body).not.toContain(OAKLAND.zip)
  }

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
  await expect(ann.getByRole('button', { name: /^Print and post/ })).toHaveCount(0)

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
    data: { photoIds: [], leadId: null, recipientId: bobs.user.id, maxPages: 4 },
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
  await expect(ann.getByRole('button', { name: 'Make the proofs' })).toBeEnabled()
  expect(await scanPage(ann)).toEqual([])

  // Two households in one go, against a stand-in for the renderer and printer.
  const [{ id: annId }] = read<{ id: string }>('SELECT id FROM users WHERE email = ?', [
    session.user.email,
  ]) as [{ id: string }]
  const printer = await standInPrinter(ann, annId)
  const steps = ann.getByRole('region', { name: 'Read the proofs, then post them' })
  const copyFor = (name: string) => steps.getByRole('listitem').filter({ hasText: `${name}.` })
  await steps.getByRole('button', { name: 'Make the proofs' }).click()
  for (const name of ['Ann Tester', 'Bob Tester']) {
    await expect(copyFor(name)).toContainText('The proof is ready: 2 pages.')
  }
  // Words for Bob are on his copy alone: his needs another proof, hers stands.
  await wordsFor(/^A few words for Bob/)
    .getByLabel('On the front page, under the masthead')
    .fill('Dear Bob, here is this month so far.')
  await expect(copyFor('Bob Tester')).toContainText('Ready for its proof.')
  await expect(copyFor('Ann Tester')).toContainText('The proof is ready: 2 pages.')
  await steps.getByRole('button', { name: 'Make the proofs' }).click()
  await expect(copyFor('Bob Tester')).toContainText('The proof is ready: 2 pages.')
  expect(printer.proofs).toHaveLength(3)

  await openProof(ann, 'Ann Tester')
  await openProof(ann, 'Bob Tester')
  await steps.getByRole('button', { name: 'Print and post 2 copies' }).click()
  const dialog = ann.getByRole('dialog', { name: 'Print and post these gazettes' })
  await expect(dialog.getByRole('listitem')).toHaveCount(2)
  await dialog.getByRole('button', { name: 'Print and post them' }).click()
  await expect(steps.getByText('This gazette has gone to everyone it can go to.')).toBeVisible()
  expect(printer.posts).toHaveLength(2)
  await expect(goes.getByText('this issue has gone to them')).toHaveCount(2)
  await expect(goes.getByRole('checkbox', { name: /Bob/ })).toBeDisabled()
  const went = read<{ recipient_id: string }>(
    "SELECT recipient_id FROM print_orders WHERE family_id = ? AND status = 'printing'",
    [familyId],
  )
  expect(went.map((row) => row.recipient_id).toSorted()).toEqual([annId, bobs.user.id].toSorted())
  expect(await scanPage(ann)).toEqual([])

  await close()
})
