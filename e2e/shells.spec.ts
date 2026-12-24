import { expect, type Page } from '@playwright/test'
import { note, send, test, toBench, toDrawing } from './bench'

const open = async (page: Page) => {
  await page.goto('./#/p11-cordless-drill')
  await expect(page.getByRole('heading', { name: 'Cordless drill', exact: true })).toBeVisible()
}
/** Changes the colleague's frame, which is there already. */
const change = async (page: Page, { value, unequal }: { value: string; unequal?: string }) => {
  await toDrawing(page)
  await page.getByLabel('Profile of a surface tolerance in mm').fill(value)
  if (unequal === undefined) return
  await page.getByRole('button', { name: 'Unequally disposed' }).click()
  await page.getByLabel(/^How much of the tolerance is outside/).fill(unequal)
}

test.describe('puzzle 11, two halves around a motor', () => {
  test('the colleague’s drawing works, but leaves good halves on the pallet', async ({ page }) => {
    await open(page)
    await toBench(page)
    await expect(page.getByText('All 12 turned down')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('Closes, but wasteful')
    await expect(note(page)).toContainText('You got 0 of the 12 back, and 8 more would have been fine')
  })

  const answers: [string, { value: string; unequal?: string }, string, RegExp][] = [
    ['a zone that only grows away from the motor is the answer', { value: '0.2', unequal: '0.05' }, 'Closed, and quiet', /You got 8 of the 12 back/],
    ['a zone that grows both ways keeps the halves apart', { value: '0.2' }, 'Stays 2.681 open', /⌀35\.9 for a motor of ⌀36/],
    ['a zone that grows too far lets the motor rattle', { value: '0.3', unequal: '0.05' }, 'The motor rattles', /0\.65 of room/],
  ]
  for (const [name, frame, head, words] of answers) {
    test(name, async ({ page }) => {
      await open(page)
      await change(page, frame)
      await send(page)
      await expect(note(page)).toContainText(head)
      await expect(note(page)).toContainText(words)
    })
  }

  test('the pallet is sorted again as the drawing changes, and the drill shows what it needs', async ({ page }) => {
    await open(page)
    await change(page, { value: '0.2', unequal: '0.05' })
    await toBench(page)
    await expect(page.getByText('Takes back 8 of 12')).toBeVisible()
    await page.getByLabel('Half on the pallet').fill('5')
    await expect(page.getByLabel('Half on the pallet')).toHaveAttribute('aria-valuetext', /half 5, 0\.22 deeper/)
    await page.getByRole('button', { name: 'Closed', exact: true }).click()
    await expect(page.getByText('No room to spare', { exact: true })).toBeVisible()
    await page.getByLabel(/^Both grooves/).fill('-1')
    await page.getByLabel(/^Motor/).fill('0')
    await expect(page.getByText('0.45 of room').first()).toBeVisible()
    await toDrawing(page)
    await page.getByRole('tab', { name: /^Motor/ }).click()
    await expect(page.getByRole('group', { name: /drill/i })).toContainText('0.45 of room')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})

test.describe('drawn in 3D', () => {
  test.use({ solid: true })
  const films: [string, { value: string; unequal?: string }, RegExp][] = [
    ['closes, runs and gets the good halves back', { value: '0.2', unequal: '0.05' }, /^Back to the pallet/],
    ['stays open', { value: '0.2' }, /^Cut open across the motor/],
    ['rattles', { value: '0.3', unequal: '0.05' }, /^Cut open across the motor/],
  ]
  for (const [name, frame, last] of films) {
    test(`the drill plays to the end where it ${name}`, async ({ page }) => {
      await open(page)
      await change(page, frame)
      await send(page)
      await expect(page.locator('canvas')).toBeVisible()
      const rule = page.getByLabel('Move through the release')
      const most = Number(await rule.getAttribute('max'))
      for (const share of [0.1, 0.35, 0.55, 0.75, 0.98]) await rule.fill(String(Number((Math.floor((share * most) / 0.05) * 0.05).toFixed(2))))
      await expect(page.getByText(last)).toBeVisible()
      // The lens goes when the drill makes way for the pallet, and takes its line along.
      if (last.source.includes('pallet')) await expect(page.locator('.lens-link')).toHaveAttribute('d', '')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    })
  }
})
