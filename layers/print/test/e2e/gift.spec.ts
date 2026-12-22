// Giving the gazette to someone with no account, in Chromium, with the
// renderer stood in for: not for sale says so and offers nothing; then, for one
// that is paid for, the address, the giver's own, the words, the pages that
// have to be opened before they can be approved, and stopping the note. Then
// the person turns up in the family, is asked, says yes, and has their own
// address from there on. The printer's side is in gift-handoff.test.ts.

import { expect, test } from '../../../../test/e2e/fixtures'
import { scanPage } from '../../../../test/lib/axe'

import { makePair, open, reload } from '../../../letters/test/e2e/helpers'

import { CHICAGO, OAKLAND, payFor, read, standInAnswer, typeAddress, write } from './helpers'

const fetchy = { 'x-requested-with': 'fetch' }

test('a gazette given to someone with no account, with a note ahead of it', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const { ann, bob, close } = await makePair(browser, baseURL!)
  await ann.getByLabel('Start a family').fill('The Givers')
  await ann.getByRole('button', { name: 'Start the family' }).click()
  await ann.waitForURL(/\/family\/[0-9a-f-]{36}$/)
  const familyId = new URL(ann.url()).pathname.split('/').pop()!
  const session = (await (await ann.request.get('/api/_auth/session')).json()) as {
    user: { id: string; email: string }
  }

  await open(ann, `/room/${familyId}/gift`)
  await expect(ann.getByText('The gazette by post is not for sale yet.')).toBeVisible()
  await expect(ann.getByLabel('What the family calls them')).toHaveCount(0)
  expect(await scanPage(ann)).toEqual([])

  const made = await ann.request.post(`/api/print/${familyId}/people`, {
    data: { name: 'Nana' },
    headers: fetchy,
  })
  expect(made.ok()).toBe(true)
  const [nana] = read<{ id: string }>('SELECT id FROM room_post_people WHERE family_id = ?', [
    familyId,
  ])
  payFor(familyId, session.user.email, nana!.id)

  await open(ann, `/room/${familyId}/gift?for=${nana!.id}`)
  await expect(ann.getByRole('heading', { name: 'Where do they live?' })).toBeVisible()
  expect(await scanPage(ann)).toEqual([])
  const main = ann.getByRole('main')
  await typeAddress(ann, main, ['Their name, as it goes on the envelope', 'Rose Lee'])
  await ann.getByRole('button', { name: "Save Nana's address" }).click()

  await expect(ann.getByRole('heading', { name: 'Where do you live?' })).toBeFocused()
  await typeAddress(ann, main, ['Your name', 'Ann Tester'], OAKLAND, 'California')
  await ann.getByRole('button', { name: 'Save your address' }).click()

  await expect(ann.getByRole('heading', { name: 'What do you want to say?' })).toBeFocused()
  await expect(ann.getByLabel('How it starts')).toHaveValue('Dear Nana,')
  await ann.getByLabel('What you want to say').fill('The plums are ripe.')
  expect(await scanPage(ann)).toEqual([])

  await ann.route('**/api/print/*/gift/*/pages', (route) =>
    standInAnswer(route, () => {
      const at = Math.floor(Date.now() / 1000)
      const changed =
        route.request().method() === 'POST'
          ? "UPDATE gift_notes SET proof_key = 'print/e2e/gift.pdf', read_at = NULL, updated_at = ? WHERE giver_id = ?"
          : 'UPDATE gift_notes SET read_at = ? WHERE giver_id = ?'
      write(changed, [at, session.user.id])
      return { json: { ok: true } }
    }),
  )
  await ann.getByRole('button', { name: 'Save it and make the pages' }).click()
  await expect(ann.getByRole('heading', { name: 'Read the pages' })).toBeFocused()
  // Until they are opened there is nothing to say yes to, on the page or past it.
  await expect(ann.getByRole('button', { name: /The pages are right/ })).toHaveCount(0)
  const early = await ann.request.post(`/api/print/${familyId}/gift/${nana!.id}/approve`, {
    data: { arriveBy: null },
    headers: fetchy,
  })
  expect(early.status()).toBe(409)
  // The tab a PDF opens in is outside what this page can stand in for.
  write('UPDATE gift_notes SET read_at = ? WHERE giver_id = ?', [
    Math.floor(Date.now() / 1000),
    session.user.id,
  ])
  await reload(ann)
  await expect(ann.getByText(/It goes to the printer on/)).toBeVisible()
  expect(await scanPage(ann)).toEqual([])
  await ann.getByRole('button', { name: 'The pages are right. Post them' }).click()

  await expect(ann.getByRole('heading', { name: 'What happens now' })).toBeFocused()
  await expect(ann.getByText(/The note goes to the printer on/)).toBeVisible()
  expect(await scanPage(ann)).toEqual([])
  await ann.getByRole('button', { name: 'Stop the note' }).click()
  await ann.getByRole('dialog').getByRole('button', { name: 'Stop the note' }).click()
  await expect(ann.getByText('The note is stopped.')).toBeVisible()
  expect(read('SELECT status FROM gift_notes WHERE giver_id = ?', [session.user.id])).toEqual([
    { status: 'stopped' },
  ])

  // Bob turns out to be Nana. Ann says so, and only Bob can say it is true.
  const bobs = (await (await bob.request.get('/api/_auth/session')).json()) as {
    user: { id: string; email: string }
  }
  await open(ann, `/family/${familyId}`)
  await ann.getByLabel('Their email').fill(bobs.user.email)
  await ann.getByRole('button', { name: 'Send invitation' }).click()
  const link = new URL((await ann.getByTestId('family-invite-link').innerText()).trim())
  await open(bob, link.pathname)
  await bob.getByRole('button', { name: 'Accept the invitation' }).click()
  await bob.waitForURL(`**/room/${familyId}`)

  // Nobody but Ann, who typed it and pays, is shown the street.
  await open(bob, `/room/${familyId}/gazette/post`)
  await expect(bob.getByText(CHICAGO.line1)).toHaveCount(0)
  const said = await ann.request.post(`/api/print/${familyId}/people/${nana!.id}/joined`, {
    data: { member: bobs.user.id },
    headers: fetchy,
  })
  expect(said.ok()).toBe(true)
  await reload(bob)
  const question = bob.getByRole('region', { name: 'Are you Nana?' })
  await expect(question.getByText(/an address in\s+Illinois/)).toBeVisible()
  await expect(bob.getByText(CHICAGO.line1)).toHaveCount(0)
  expect(await scanPage(bob)).toEqual([])
  await question.getByRole('button', { name: 'Yes, that is me' }).click()
  await expect(
    bob.getByRole('region', { name: 'Your address' }).getByText(CHICAGO.line1),
  ).toBeVisible()
  // Kept a week to say who Nana became, for a payment on its way.
  expect(
    read('SELECT joined_as FROM room_post_people WHERE family_id = ? AND joined_at IS NOT NULL', [
      familyId,
    ]),
  ).toEqual([{ joined_as: bobs.user.id }])

  await close()
})
