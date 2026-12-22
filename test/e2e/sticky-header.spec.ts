// The sticky header and the scroll position. The header sticks from `sm` up only
// (app/layouts/default.vue), so this runs at laptop width. Two promises that
// pull against each other (app/assets/css/main.css › Base):
//
//   * closing a header menu returns focus to its trigger without scrolling;
//   * nothing focused or jumped to below the header ends up underneath it.
//
// Root `scroll-padding` keeps the second and breaks the first: the page jumps up
// every time a menu closes.

import type { Page } from '@playwright/test'

import { expect, test, uniqueEmail } from './fixtures'

const LAPTOP = { width: 1280, height: 720 }
const LONG_PAGE = '/terms'
const SCROLLED_TO = 900

const scrollY = (page: Page) => page.evaluate(() => Math.round(window.scrollY))

async function openLongPage(page: Page) {
  await page.setViewportSize(LAPTOP)
  await page.goto(LONG_PAGE)
  // The menus do nothing until the page has hydrated.
  await page.waitForLoadState('networkidle')
}

async function scrollDown(page: Page) {
  await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), SCROLLED_TO)
  expect(await scrollY(page), `${LONG_PAGE} is long enough to scroll`).toBe(SCROLLED_TO)
}

/** Open and close the header's one menu, and expect the page to stay put. */
async function expectMenuToHoldScroll(page: Page) {
  const trigger = page.locator('header [aria-haspopup]:visible')
  await expect(trigger).toHaveCount(1)

  await scrollDown(page)
  await trigger.click()
  await expect(trigger).toHaveAttribute('aria-expanded', 'true')
  await page.keyboard.press('Escape')
  await expect(trigger).toHaveAttribute('aria-expanded', 'false')
  // Focus coming back is what used to scroll the page, so wait for it.
  await expect(trigger).toBeFocused()
  expect(await scrollY(page), 'scroll after closing the header menu').toBe(SCROLLED_TO)
}

test('closing the signed-in menu leaves the page where it was', async ({ signInAs }) => {
  const { page } = await signInAs(uniqueEmail('header-menus'))
  await openLongPage(page)
  await expectMenuToHoldScroll(page)
})

test('the skip link and Shift+Tab never stop under the header', async ({ page }) => {
  await openLongPage(page)

  /** How far the focused element sits below the header; negative is underneath it. */
  const clearance = () =>
    page.evaluate(() => {
      const header = document.querySelector('header')!.getBoundingClientRect()
      return document.activeElement!.getBoundingClientRect().top - header.bottom
    })

  await scrollDown(page)
  await page.locator('a[href="#main"]').focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main')).toBeFocused()
  await expect.poll(clearance).toBeGreaterThanOrEqual(0)

  // Up from the last footer link until focus leaves the page content.
  await page.locator('footer a').last().focus()
  const inContent = () =>
    page.evaluate(() => document.activeElement!.closest('main, footer') !== null)
  let stops = 0
  while (await inContent()) {
    const name = await page.evaluate(() => document.activeElement!.textContent?.trim())
    expect(await clearance(), `"${name}" is clear of the header`).toBeGreaterThanOrEqual(0)
    stops++
    await page.keyboard.press('Shift+Tab')
  }
  expect(stops).toBeGreaterThan(1)
})
