// Someone who posts without paying, in Chromium: from the posting page's "Who
// it goes to" she adds the address of a member who has none, ticks him without
// a reload, sees and corrects the one she typed, and loses both once he saves
// his own. The rule itself is covered in print-typed-by-tester.test.ts.

import { expect, test } from '../../../../test/e2e/fixtures'

import { makePair, open, reload } from '../../../letters/test/e2e/helpers'

import { addPhoto, CHICAGO, OAKLAND, typeAddress, write } from './helpers'

test('a tester adds a relative’s address from the posting page, until he saves his own', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const { ann, bob, close } = await makePair(browser, baseURL!)

  await ann.getByLabel('Start a family').fill('The Addressers')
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
  // A photo dated now: this month's gazette, as it stands.
  expect(await addPhoto(ann, familyId)).toEqual([201])
  const issueId = new Date().toISOString().slice(0, 7)
  const session = (await (await ann.request.get('/api/_auth/session')).json()) as {
    user: { email: string }
  }
  write("UPDATE users SET role = 'admin' WHERE email = ?", [session.user.email])

  // Nobody has an address: Bob cannot be ticked, and Ann is offered his, not hers.
  await open(ann, `/room/${familyId}/post/${issueId}`)
  await expect(ann.getByRole('heading', { name: /^Post the gazette, / })).toBeVisible()
  const goes = ann.getByRole('region', { name: 'Who it goes to' })
  await expect(goes.getByRole('checkbox', { name: /Bob/ })).toBeDisabled()
  await expect(goes.getByText('or you can add it for them below')).toBeVisible()
  await expect(
    ann.getByText(', unless you added it for them and they have not saved their own.'),
  ).toBeVisible()
  await expect(goes.getByRole('button', { name: "Add Ann Tester's address" })).toHaveCount(0)
  await goes.getByRole('button', { name: "Add Bob Tester's address" }).click()
  await typeAddress(ann, goes, ['Their name, as it goes on the envelope', 'Bob Tester'])
  await goes.getByRole('button', { name: "Save Bob Tester's address" }).click()

  // Without a reload: his state, ticked, and hers to correct.
  await expect(goes.getByText('address on file, Illinois')).toBeVisible()
  await expect(goes.getByRole('checkbox', { name: /Bob/ })).toBeChecked()
  const correct = goes.getByRole('button', { name: "See or correct Bob Tester's address" })
  await correct.click()
  await expect(goes.getByText(CHICAGO.line1)).toBeVisible()
  await goes.getByRole('button', { name: 'Correct the address' }).click()
  await goes.getByLabel('Street address').fill('2481 N Burling St')
  const save = goes.getByRole('button', { name: "Save Bob Tester's address" })
  await save.click()
  // The form closes when the save lands; opening it sooner would close it instead.
  await expect(save).toHaveCount(0)
  await correct.click()
  await expect(goes.getByText('2481 N Burling St')).toBeVisible()

  // Bob saves his own. From then on it is his alone.
  await open(bob, `/room/${familyId}/gazette/post`)
  const his = bob.getByRole('region', { name: 'Your address' })
  await expect(his.getByText('2481 N Burling St')).toBeVisible()
  await his.getByRole('button', { name: 'Change your address' }).click()
  await typeAddress(bob, his, ['Your name', 'Bob Tester'], OAKLAND, 'California')
  await his.getByRole('button', { name: 'Save your address' }).click()
  await expect(his.getByText('Only you see your address.')).toBeVisible()

  await reload(ann)
  await expect(goes.getByText('address on file, California')).toBeVisible()
  await expect(goes.getByRole('button', { name: /Bob Tester's address/ })).toHaveCount(0)
  await expect(goes.getByText('2481 N Burling St')).toHaveCount(0)
  const late = await ann.request.post(`/api/print/${familyId}/members/${bobs.user.id}/address`, {
    data: { name: 'Bob Tester', ...CHICAGO },
    headers: { 'x-requested-with': 'fetch' },
  })
  expect(late.status()).toBe(409)

  await close()
})
