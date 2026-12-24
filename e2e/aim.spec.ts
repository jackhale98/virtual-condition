import { expect, type Page } from '@playwright/test'
import { drawFrame, note, send, test, toBench, toDrawing } from './bench'

const open = async (page: Page) => {
  await page.goto('./#/p05-survey-laser')
  await expect(page.getByRole('heading', { name: 'Survey laser', exact: true })).toBeVisible()
}

test.describe('puzzle 5, a beam that has to hit a mark far away', () => {
  test('the colleague’s drawing misses, and a second frame puts it right', async ({ page }) => {
    await open(page)
    await send(page)
    await expect(note(page)).toContainText('The elevator gets stuck')
    await expect(note(page)).toContainText('197.75 from its mark')
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await drawFrame(page, 'Perpendicularity', { value: '0.05', datums: ['A'] })
    await send(page)
    await expect(note(page)).toContainText('The elevator reaches the top')
    await expect(note(page)).toContainText('none of that is wasted')
  })

  const second: [string, string, string, RegExp][] = [
    ['a second frame that is still too wide', '0.1', 'The elevator gets stuck', /39\.75 from its mark/],
    ['a second frame that is closer than the job needs', '0.02', 'wasteful', /of every 100/],
  ]
  for (const [name, value, head, words] of second) {
    test(name, async ({ page }) => {
      await open(page)
      await drawFrame(page, 'Perpendicularity', { value, datums: ['A'] })
      await send(page)
      await expect(note(page)).toContainText(head)
      await expect(note(page)).toContainText(words)
    })
  }

  test('at MMC a larger bore leans more, and the beam misses', async ({ page }) => {
    await open(page)
    await drawFrame(page, 'Perpendicularity', { value: '0.05', modifier: 'M', datums: ['A'] })
    await send(page)
    await expect(note(page)).toContainText('The elevator gets stuck')
    await expect(note(page)).toContainText('59.5 from its mark')
  })

  test('the shaft says where the mark is, and the bench shows where the beam lands', async ({ page }) => {
    await open(page)
    await toDrawing(page)
    await page.getByRole('tab', { name: /^Shaft/ }).click()
    await expect(page.getByRole('group', { name: /the elevator shaft with the laser/i })).toContainText('19.8 m')
    await toBench(page)
    await page.getByRole('button', { name: 'In the shaft', exact: true }).click()
    await expect(page.getByText('Lands 197.75 off its mark')).toBeVisible()
    await page.getByLabel(/^Bore lean/).fill('0')
    await expect(page.getByText('Lands 0.25 off its mark')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})

test.describe('drawn in 3D', () => {
  test.use({ solid: true })
  for (const right of [false, true]) {
    test(`the elevator plays to the end where it ${right ? 'reaches the top' : 'gets stuck'}`, async ({ page }) => {
      await open(page)
      if (right) await drawFrame(page, 'Perpendicularity', { value: '0.05', datums: ['A'] })
      await send(page)
      await expect(page.locator('canvas')).toBeVisible()
      const rule = page.getByLabel('Move through the release')
      const most = Number(await rule.getAttribute('max'))
      for (const share of [0.1, 0.35, 0.55, 0.75, 0.98]) await rule.fill(String(Number((Math.floor((share * most) / 0.05) * 0.05).toFixed(2))))
      await expect(page.getByText(/^Cut open along the beam/)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    })
  }
})
