import { readdirSync } from 'node:fs'
import { expect, test } from '@playwright/test'

/** Small tablets and phones, both ways up, and what a laptop leaves under the bars of its browser. */
const tight = [[744, 1133], [768, 1024], [360, 640], [375, 667], [667, 375], [844, 390], [960, 600], [1100, 620], [1280, 600], [1280, 560], [1366, 625], [2560, 1300]] as const

test.describe('at every size of screen', () => {
  test.skip(({ viewport }) => viewport?.width !== 1440, 'It sets its own sizes.')

  for (const id of readdirSync('puzzles')) {
    test(`${id} opens with its drawing`, async ({ page }) => {
      const broken: string[] = []
      page.on('pageerror', (e) => broken.push(e.message))
      await page.goto(`#/${id}`)
      for (const [width, height] of tight) {
        await page.setViewportSize({ width, height })
        await expect(page.locator('.page-view svg.drawing'), `${width} × ${height}`).toBeVisible()
        // Once the page has settled into its new size, nothing hangs over the side.
        await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} × ${height}`).toBe(0)
        expect([width, height, broken]).toEqual([width, height, []])
      }
      // The other sheets on the lowest page there is.
      await page.setViewportSize({ width: 1100, height: 610 })
      const tabs = page.getByRole('tab')
      for (let i = 0; i < await tabs.count(); i++) {
        await tabs.nth(i).click()
        const [sheet, paper] = [await page.locator('.page-view svg').first().boundingBox(), await page.locator('.page-view').boundingBox()]
        expect(sheet && paper && [sheet.height > 60, sheet.y + sheet.height <= paper.y + paper.height + 1, sheet.x + sheet.width <= paper.x + paper.width + 1]).toEqual([true, true, true])
      }
      expect(broken).toEqual([])
    })
  }
})

test('shows the drawing when the bench does not load', async ({ page }) => {
  await page.route(/Bench-.*\.js/, (route) => route.abort())
  await page.goto('#/p07-robot-wrist')
  await expect(page.locator('.page-view svg.drawing')).toBeVisible()
  await expect(page.getByText('The bench did not load.')).toBeAttached()
})

test('says so when a page cannot be shown, and where to report it', async ({ page }) => {
  await page.addInitScript(() => { window.matchMedia = () => { throw new Error('No media here') } })
  await page.goto('#/p07-robot-wrist')
  await expect(page.getByRole('heading', { name: 'This page did not open' })).toBeVisible()
  await expect(page.getByText('No media here')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Tell us about it' })).toHaveAttribute('href', /p07-robot-wrist.*No\+media\+here/)
})
