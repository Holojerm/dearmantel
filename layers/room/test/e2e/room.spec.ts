// A family room in Chromium: a member adds a photo, which is made smaller in
// the browser first; everyone in the family sees it; only whoever added it
// can change it; and someone who leaves the family is shut out at once.

import { readFile } from 'node:fs/promises'

import { expect, test } from '../../../../test/e2e/fixtures'

import { makePair, open } from '../../../letters/test/e2e/helpers'

// A 1 × 1 PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

test('a family room: photos added, shared, and closed to those who leave', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000)
  const { ann, bob, close } = await makePair(browser, baseURL!)

  // ── A family of two ────────────────────────────────────────────────────────
  await ann.getByLabel('Start a family').fill('The Roomers')
  await ann.getByRole('button', { name: 'Start the family' }).click()
  await ann.waitForURL(/\/family\/[0-9a-f-]{36}$/)
  const familyId = new URL(ann.url()).pathname.split('/').pop()!
  const session = (await (await bob.request.get('/api/_auth/session')).json()) as {
    user: { email: string }
  }
  await ann.getByLabel('Their email').fill(session.user.email)
  await ann.getByRole('button', { name: 'Send invitation' }).click()
  const link = new URL((await ann.getByTestId('family-invite-link').innerText()).trim())
  await open(bob, link.pathname)
  await bob.getByRole('button', { name: 'Accept the invitation' }).click()
  // Accepting leads to the room.
  await bob.waitForURL(`**/room/${familyId}`)
  await expect(bob.getByTestId('welcome-note')).toContainText('You are in')

  // ── Ann adds a photo: what is sent is a JPEG the browser redrew ────────────
  await ann.getByRole('link', { name: 'The family room' }).click()
  await ann.waitForURL(`**/room/${familyId}`)
  await expect(
    ann.getByText('Everyone in the family sees this room, and we could read what is in it.'),
  ).toBeVisible()
  await expect(ann.getByText('No photos here yet.')).toBeVisible()
  const uploaded = ann.waitForResponse(
    (response) =>
      response.url().endsWith(`/api/room/${familyId}/photos`) &&
      response.request().method() === 'POST',
  )
  await ann
    .getByLabel('Choose photos to add')
    .setInputFiles({ name: 'plums.png', mimeType: 'image/png', buffer: PNG })
  expect((await uploaded).status()).toBe(201)
  await expect(ann.getByRole('button', { name: 'Open photo' })).toHaveCount(1)
  await expect(ann.getByText(/^1 photo, /)).toBeVisible()

  const picture = await ann.request.get(
    (await ann.getByRole('button', { name: 'Open photo' }).locator('img').getAttribute('src'))!,
  )
  expect(picture.headers()['content-type']).toBe('image/jpeg')
  expect(picture.headers()['cache-control']).toContain('private')
  expect((await picture.body()).subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]))

  // ── She captions it and files it in an album ───────────────────────────────
  await ann.getByRole('button', { name: 'New album' }).click()
  await ann.getByLabel('Album name').fill('Summer')
  await ann.getByRole('button', { name: 'Create album' }).click()
  await ann.waitForURL(/album=[0-9a-f-]{36}/)
  await expect(ann.getByRole('heading', { name: 'Summer' })).toBeVisible()
  await ann.getByRole('link', { name: 'All', exact: true }).click()
  await ann.getByRole('button', { name: 'Open photo' }).click()
  await ann.getByLabel('Caption', { exact: true }).fill('The plum tree')
  await ann.getByLabel('Album', { exact: true }).click()
  await ann.getByRole('option', { name: 'Summer' }).click()
  await ann.getByRole('button', { name: 'Save' }).click()
  await ann.keyboard.press('Escape')
  await expect(ann.getByRole('button', { name: 'Open photo: The plum tree' })).toBeVisible()

  // ── Bob sees it and cannot change it ───────────────────────────────────────
  // He is in one family, so "Room" opens its room.
  await bob.getByRole('link', { name: 'Room', exact: true }).click()
  await bob.waitForURL(`**/room/${familyId}`)
  await bob.getByRole('button', { name: 'Open photo: The plum tree' }).click()
  await expect(bob.getByRole('img', { name: 'The plum tree' })).toBeVisible()
  await expect(bob.getByLabel('Caption', { exact: true })).toHaveCount(0)
  await expect(bob.getByRole('button', { name: 'Delete photo' })).toHaveCount(0)

  // ── He keeps a copy of the room: the photo, a page that shows it, the list ──
  await bob.keyboard.press('Escape')
  await bob.getByRole('link', { name: 'Keep a copy of the room' }).click()
  await expect(bob.getByText('1 photo, under 1 MB')).toBeVisible()
  const saving = bob.waitForEvent('download')
  await bob.getByRole('button', { name: 'Save the copy' }).click()
  const download = await saving
  expect(download.suggestedFilename()).toMatch(
    /^Dear Mantel room The Roomers \d{4}-\d{2}-\d{2}\.zip$/,
  )
  const copy = (await readFile(await download.path())).toString('latin1')
  expect(copy).toContain('The Roomers/photos/Summer/')
  expect(copy).toContain('The Roomers/photos.html')
  expect(copy).toContain('<p>The plum tree</p>')
  expect(copy).toContain('where-everyone-is.txt')
  await expect(bob.getByText('Saved 1 photo.')).toBeVisible()
  await bob.getByRole('link', { name: 'Photos', exact: true }).click()

  // ── He says where he is: a city from the list, shown to the family ─────────
  await bob.getByRole('link', { name: 'Where everyone is' }).click()
  await expect(bob.getByText('Has not said')).toHaveCount(2)
  await expect(bob.getByTestId('map')).toHaveCount(0)
  // The city his post arrives in is offered as one press; he need not type it.
  await bob.getByRole('button', { name: 'I am in Chicago' }).click()
  await expect(bob.getByText(/^Chicago, US/)).toBeVisible()
  await expect(bob.getByRole('button', { name: 'I am in Chicago' })).toHaveCount(0)
  await expect(bob.getByLabel('Your city now')).toBeVisible()
  await open(ann, `/room/${familyId}/where`)
  await expect(ann.getByText(/^Chicago, US/)).toBeVisible()
  await expect(ann.getByText('Has not said')).toHaveCount(1)
  // The map shows one city, drawn by the server with coastlines around it.
  await expect(ann.getByTestId('map-place')).toHaveCount(1)
  expect(
    (await ann.getByTestId('map').locator('path').nth(1).getAttribute('d'))!.length,
  ).toBeGreaterThan(1000)

  // ── The gazette: this month's is not out until the month is over ───────────
  await ann.getByRole('link', { name: 'Gazette' }).click()
  await expect(ann.getByText('There is no gazette yet.')).toBeVisible()
  const thisMonth = new Date().toISOString().slice(0, 7)
  expect((await ann.request.get(`/api/room/${familyId}/issues/${thisMonth}`)).status()).toBe(404)
  await open(ann, `/room/${familyId}/gazette/${thisMonth}`)
  await expect(ann.getByText('There is no issue for that time.')).toBeVisible()
  await open(ann, `/room/${familyId}`)

  // ── He leaves the family: the room and its pictures close to him ───────────
  await open(bob, `/family/${familyId}`)
  await bob.getByRole('button', { name: 'Leave The Roomers' }).click()
  await bob.waitForURL('**/people')
  expect((await bob.request.get(`/api/room/${familyId}`)).status()).toBe(404)
  expect((await bob.request.get(picture.url())).status()).toBe(404)
  await open(bob, `/room/${familyId}`)
  await expect(bob.getByText('You are not in that family.')).toBeVisible()

  // ── Ann deletes the photo ──────────────────────────────────────────────────
  await ann.getByRole('button', { name: 'Open photo: The plum tree' }).click()
  await ann.getByRole('button', { name: 'Delete photo' }).click()
  await expect(ann.getByText('No photos here yet.')).toBeVisible()
  expect((await ann.request.get(picture.url())).status()).toBe(404)

  await close()
})

test('a family started from the rooms page, and another from inside its room', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000)
  const { ann, close } = await makePair(browser, baseURL!)

  await open(ann, '/rooms')
  await expect(ann.getByRole('heading', { name: 'Start a family' })).toBeVisible()
  await ann.getByLabel("The family's name").fill('The Hearths')
  await ann.getByRole('button', { name: 'Start the family' }).click()
  // Its members are invited from the family's page, which the room does not have.
  await ann.waitForURL(/\/family\/[0-9a-f-]{36}$/)
  const familyId = new URL(ann.url()).pathname.split('/').pop()!

  // One family: Room opens its room, which leads back to every room.
  await open(ann, '/rooms')
  await ann.waitForURL(`**/room/${familyId}`)
  await ann.getByRole('link', { name: 'Your family rooms, or start another family' }).click()
  await ann.waitForURL('**/rooms?all')
  await expect(ann.getByRole('link', { name: 'Open the room of The Hearths' })).toBeVisible()
  await expect(ann.getByRole('heading', { name: 'Start another family' })).toBeVisible()

  await close()
})

test('one upload goes to every room that is ticked, and the choice is remembered', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(150_000)
  const { ann, close } = await makePair(browser, baseURL!)
  const start = async (name: string) => {
    await open(ann, '/rooms?all')
    await ann.getByLabel("The family's name").fill(name)
    await ann.getByRole('button', { name: 'Start the family' }).click()
    await ann.waitForURL(/\/family\/[0-9a-f-]{36}$/)
    return new URL(ann.url()).pathname.split('/').pop()!
  }
  const uptons = await start('The Uptons')
  const downs = await start('The Downs')
  const posted = (familyId: string) =>
    ann.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/room/${familyId}/photos`) &&
        response.request().method() === 'POST',
    )
  const choose = () =>
    ann
      .getByLabel('Choose photos to add')
      .setInputFiles({ name: 'plums.png', mimeType: 'image/png', buffer: PNG })

  // ── In two families, choosing a photo asks which rooms it goes in ──────────
  await open(ann, `/room/${uptons}`)
  await choose()
  const sheet = ann.getByRole('dialog', { name: 'Add a photo' })
  await expect(sheet.getByLabel('The Uptons (this room)')).toBeChecked()
  await expect(sheet.getByLabel('The Downs')).not.toBeChecked()
  await expect(sheet.getByText('Everyone in The Uptons will see this photo')).toBeVisible()
  await sheet.getByLabel('The Downs').check()
  // The line that says who sees it names every room that is ticked.
  await expect(
    sheet.getByText('Everyone in The Uptons and The Downs will see this photo'),
  ).toBeVisible()
  // The sheet asks only where: a caption is written beside the photo.
  await expect(sheet.getByLabel('Caption')).toHaveCount(0)
  const [here, there] = [posted(uptons), posted(downs)]
  await sheet.getByRole('button', { name: 'Add the photo' }).click()
  expect((await here).status()).toBe(201)
  expect((await there).status()).toBe(201)
  await expect(ann.getByText('In The Uptons and The Downs.')).toBeVisible()
  // One caption, written once the photo is in, is saved to both rooms' copies.
  const uploads = ann.getByRole('region', { name: 'Uploads' })
  await uploads.getByLabel('Caption for plums.png').fill('Both houses')
  await uploads.getByLabel('Caption for plums.png').press('Tab')
  await expect(uploads.getByText('Caption saved.')).toBeVisible()
  await uploads.getByRole('button', { name: 'Done' }).click()
  await expect(ann.getByRole('button', { name: 'Open photo: Both houses' })).toHaveCount(1)

  // ── The other room has its own copy, caption and all ───────────────────────
  await open(ann, `/room/${downs}`)
  await expect(ann.getByRole('button', { name: 'Open photo: Both houses' })).toHaveCount(1)
  await expect(ann.getByText(/^1 photo, /)).toBeVisible()

  // ── Next time both rooms start ticked; unticked, a room gets nothing ───────
  await choose()
  await expect(sheet.getByLabel('The Downs (this room)')).toBeChecked()
  await expect(sheet.getByLabel('The Uptons')).toBeChecked()
  await sheet.getByLabel('The Uptons').uncheck()
  const only = posted(downs)
  await sheet.getByRole('button', { name: 'Add the photo' }).click()
  expect((await only).status()).toBe(201)
  await expect(ann.getByText(/^2 photos, /)).toBeVisible()
  await open(ann, `/room/${uptons}`)
  await expect(ann.getByText(/^1 photo, /)).toBeVisible()

  // ── A room that refuses is named; trying again sends only to that room ─────
  const full = { statusCode: 413, message: 'This family room is full.' }
  await ann.route(`**/api/room/${downs}/photos`, (route) =>
    route.request().method() === 'POST'
      ? route.fulfill({ status: 413, json: full })
      : route.continue(),
  )
  await choose()
  await sheet.getByLabel('The Uptons (this room)').check()
  const taken = posted(uptons)
  await sheet.getByRole('button', { name: 'Add the photo' }).click()
  expect((await taken).status()).toBe(201)
  await expect(ann.getByText('In The Uptons.')).toBeVisible()
  await expect(ann.getByText('Not in The Downs: This family room is full.')).toBeVisible()
  await expect(ann.getByText('Not in every room')).toBeVisible()
  await ann.unroute(`**/api/room/${downs}/photos`)
  const sentAgain: string[] = []
  ann.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/photos'))
      sentAgain.push(request.url())
  })
  const late = posted(downs)
  await ann.getByRole('button', { name: 'Try plums.png again' }).click()
  expect((await late).status()).toBe(201)
  await expect(ann.getByText('In The Uptons and The Downs.')).toBeVisible()
  expect(sentAgain).toHaveLength(1)
  await expect(ann.getByText(/^2 photos, /)).toBeVisible()

  // ── The same upload sent to a room again adds nothing ──────────────────────
  const src = await ann
    .getByRole('button', { name: 'Open photo' })
    .first()
    .locator('img')
    .getAttribute('src')
  const jpeg = {
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await (await ann.request.get(src!)).body(),
  }
  const multipart = {
    file: jpeg,
    thumb: jpeg,
    width: '1',
    height: '1',
    uploadId: crypto.randomUUID(),
  }
  const first = await ann.request.post(`/api/room/${uptons}/photos`, { multipart })
  const again = await ann.request.post(`/api/room/${uptons}/photos`, { multipart })
  expect([first.status(), again.status()]).toEqual([201, 200])
  expect(((await again.json()) as { id: string }).id).toBe(
    ((await first.json()) as { id: string }).id,
  )
  await open(ann, `/room/${uptons}`)
  await expect(ann.getByText(/^3 photos, /)).toBeVisible()

  await close()
})

test('a month of photos in one go, captioned while they go up and after they land', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000)
  const { ann, close } = await makePair(browser, baseURL!)
  await open(ann, '/rooms')
  await ann.getByLabel("The family's name").fill('The Albums')
  await ann.getByRole('button', { name: 'Start the family' }).click()
  await ann.waitForURL(/\/family\/[0-9a-f-]{36}$/)
  const familyId = new URL(ann.url()).pathname.split('/').pop()!
  await open(ann, `/room/${familyId}`)

  // The room holds every photo at its door until she has typed one caption,
  // so that caption is written while the photos are still on their way.
  let letThrough!: () => void
  const held = new Promise<void>((resolve) => (letThrough = resolve))
  await ann.route(`**/api/room/${familyId}/photos`, async (route) => {
    if (route.request().method() === 'POST') await held
    await route.continue()
  })
  const names = ['one.png', 'two.png', 'three.png', 'four.png', 'five.png']
  await ann
    .getByLabel('Choose photos to add')
    .setInputFiles(names.map((name) => ({ name, mimeType: 'image/png', buffer: PNG })))

  const uploads = ann.getByRole('region', { name: 'Uploads' })
  await expect(uploads.getByRole('listitem')).toHaveCount(5)
  await expect(uploads.getByText('Added', { exact: true })).toHaveCount(0)
  await uploads.getByLabel('Caption for five.png').fill('Still on its way')
  await uploads.getByLabel('Caption for five.png').press('Tab')
  letThrough()

  await expect(uploads.getByText('Added', { exact: true })).toHaveCount(5)
  const landed = uploads.getByRole('listitem').filter({ hasText: 'two.png' })
  await landed.getByLabel('Caption for two.png').fill('Landed first')
  await landed.getByLabel('Caption for two.png').press('Tab')
  await expect(landed.getByText('Caption saved.')).toBeVisible()

  await uploads.getByRole('button', { name: 'Done' }).click()
  await expect(uploads).toHaveCount(0)
  await expect(ann.getByRole('button', { name: /^Open photo/ })).toHaveCount(5)
  await expect(ann.getByRole('button', { name: 'Open photo: Still on its way' })).toBeVisible()
  await expect(ann.getByRole('button', { name: 'Open photo: Landed first' })).toBeVisible()
  await expect(ann.getByText(/^5 photos, /)).toBeVisible()

  await close()
})
