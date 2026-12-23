// Rose has no account. Ann asks her for her stories; Rose types the code on her
// page, writes an answer and gives it; the family reads it, says that it was
// her, and may print it. Then the code is stopped, and Rose can still take back
// what she told on that tablet, and the family is not told that it was there.
// Recording needs a microphone: its rules are in story-answers.test.ts.

import type { Page } from '@playwright/test'

import { expect, test } from '../../../../test/e2e/fixtures'
import { scanPage } from '../../../../test/lib/axe'

import { device, makePair, open, reload } from '../../../letters/test/e2e/helpers'
import { read, write } from '../../../print/test/e2e/helpers'

const fetchy = { 'x-requested-with': 'fetch' }
/** The big buttons do nothing for a moment, so that a second press lands on nothing. */
const press = async (page: Page, name: string) => {
  const button = page.getByRole('button', { name, exact: true })
  await expect(button).toBeVisible()
  await page.waitForTimeout(800)
  await button.click()
}

test('someone with no account tells her family something, and takes it back', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const { ann, close } = await makePair(browser, baseURL!)
  await ann.getByLabel('Start a family').fill('The Tellers')
  await ann.getByRole('button', { name: 'Start the family' }).click()
  await ann.waitForURL(/\/family\/[0-9a-f-]{36}$/)
  const familyId = new URL(ann.url()).pathname.split('/').pop()!
  const me = (await (await ann.request.get('/api/_auth/session')).json()) as {
    user: { id: string }
  }
  write(
    'INSERT INTO room_post_people (id, family_id, name, added_by, created_at) VALUES (?, ?, ?, ?, ?)',
    [crypto.randomUUID(), familyId, 'Rose', me.user.id, Math.floor(Date.now() / 1000)],
  )

  await open(ann, `/room/${familyId}/stories`)
  await ann.getByRole('link', { name: 'Ask someone for their stories' }).click()
  await ann.getByRole('radio', { name: 'Rose' }).click()
  expect(await scanPage(ann)).toEqual([])
  // Never without her yes.
  await ann.getByRole('button', { name: 'Choose the first questions' }).click()
  await expect(ann.getByRole('alert')).toBeVisible()
  await ann.getByRole('checkbox', { name: /I have asked Rose/ }).click()
  await ann.getByRole('button', { name: 'Choose the first questions' }).click()
  await expect(ann.getByRole('heading', { name: 'Still to come' })).toBeVisible()
  expect(await scanPage(ann)).toEqual([])

  const [book] = read<{ id: string; code: string }>(
    'SELECT id, code FROM story_books WHERE family_id = ?',
    [familyId],
  )
  // As if this month's gazette had been posted to her with it.
  write(
    `UPDATE story_questions SET printed_in = '2026-12'
       WHERE id = (SELECT id FROM story_questions WHERE book_id = ? ORDER BY position LIMIT 1)`,
    [book!.id],
  )
  const [asked] = read<{ text: string }>(
    'SELECT text FROM story_questions WHERE book_id = ? AND printed_in IS NOT NULL',
    [book!.id],
  )

  const rose = await device(browser, baseURL!)
  await open(rose, '/tell')
  expect(await scanPage(rose)).toEqual([])
  await rose.getByLabel('The code').fill(`${book!.code.slice(0, 4)} ${book!.code.slice(4)}`)
  await rose.getByRole('button', { name: 'Show me the question' }).click()
  await expect(rose.getByRole('heading', { name: asked!.text })).toBeVisible()
  expect(await scanPage(rose)).toEqual([])
  await press(rose, 'Write it instead')
  await rose.getByLabel('Your answer').fill('i kept bees, once. Badly')
  await press(rose, 'Give it to the family')
  await expect(rose.getByRole('heading', { name: 'Thank you, Rose' })).toBeVisible()

  const home = `/room/${familyId}/stories/${book!.id}`
  await open(ann, home)
  await ann.getByRole('link', { name: asked!.text }).click()
  await expect(ann.getByText('i kept bees, once. Badly')).toBeVisible()
  // Whoever has the page can type. It is hers once somebody says that it is.
  await expect(ann.getByText('Nobody has said yet that it was Rose')).toBeVisible()
  expect(await scanPage(ann)).toEqual([])
  await ann.getByRole('button', { name: "These are Rose's words" }).click()
  await expect(ann.getByText('Ann Tester says that these are Rose')).toBeVisible()

  // The family asks no more questions, and the code stops with them.
  const stopped = await ann.request.patch(`/api${home}`, {
    data: { asking: false },
    headers: fetchy,
  })
  expect(stopped.ok()).toBe(true)
  await reload(rose)
  await rose.getByLabel('The code').fill(book!.code)
  await rose.getByRole('button', { name: 'Show me the question' }).click()
  await expect(rose.getByRole('alert')).toContainText('We do not know that code')
  const [told] = read<{ id: string }>('SELECT id FROM story_answers WHERE book_id = ?', [book!.id])
  const more = await rose.request.post('/api/tell/answers/typed', {
    data: { code: book!.code, questionId: null, toldOn: '2026-12-22', text: 'More.' },
    headers: fetchy,
  })
  expect(more.status()).toBe(404)

  // What she told is still hers.
  await expect(
    rose.getByRole('heading', { name: 'What you told on this phone or tablet before' }),
  ).toBeVisible()
  expect(await scanPage(rose)).toEqual([])
  await rose.getByRole('button', { name: 'Take it back' }).click()
  await expect(rose.getByRole('button', { name: 'Give it to them again' })).toBeVisible()
  await open(ann, home)
  await expect(ann.getByText('Nothing has been told yet.')).toBeVisible()
  // And another device is told nothing of it.
  const other = await device(browser, baseURL!)
  const theirs = await other.request.delete(`/api/tell/answers/${told!.id}`, { headers: fetchy })
  expect(theirs.status()).toBe(404)

  await open(ann, '/told')
  await expect(ann.getByText('You have not told any of them a story here.')).toBeVisible()
  await rose.context().close()
  await other.context().close()
  await close()
})
