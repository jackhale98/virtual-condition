import { expect, type Page } from '@playwright/test'
import { note, send, test, toBench, toDrawing } from './bench'

const open = async (page: Page) => {
  await page.goto('./#/p04-aileron-hinge')
  await expect(page.getByRole('heading', { name: 'Aileron hinge', exact: true })).toBeVisible()
}
const frame = (page: Page) => page.getByRole('group', { name: 'Position frame' })
/** Presses one letter in the frame and picks another one for its place. */
const pick = async (page: Page, from: string, to: string) => {
  await frame(page).getByRole('button', { name: `Datum ${from}`, exact: true }).click()
  await page.getByRole('menuitemradio', { name: to, exact: true }).click()
}

test.describe('puzzle 4, a hinge where only the datums can be changed', () => {
  test('two letters trade places, and then the pin goes in', async ({ page }) => {
    await open(page)
    await send(page)
    await expect(note(page)).toContainText('The pin won’t go in')
    await expect(note(page)).toContainText(/nothing over ⌀11\.878/)
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await toDrawing(page)
    await pick(page, 'B', 'C')
    await expect(frame(page).getByRole('button', { name: /^Datum / })).toHaveText(['A', 'C', 'B'])
    await send(page)
    await expect(note(page)).toContainText('The aileron swings')
    await expect(note(page)).toContainText('exactly the pin you have')
  })

  test('nothing else on the drawing can be changed', async ({ page }) => {
    await open(page)
    await toDrawing(page)
    await expect(page.getByText('You can only change the datums', { exact: false })).toBeVisible()
    await expect(frame(page)).toContainText('⌀0.1')
    await expect(page.getByLabel('Position tolerance in mm')).toHaveCount(0)
    for (const name of ['Diameter symbol', /^Material condition/, 'Remove', 'Position'] as const) await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0)
  })

  test('with a letter taken out, the bracket comes loose and the drawing comes back', async ({ page }) => {
    await open(page)
    await toDrawing(page)
    await frame(page).getByRole('button', { name: 'Datum B', exact: true }).click()
    await page.getByRole('menuitem', { name: 'Remove datum' }).click()
    await send(page)
    await expect(note(page)).toContainText('Sent back')
    // Nothing was made, so the drawing is open already. The only letter left to add is the one that was taken out.
    await toDrawing(page)
    await frame(page).getByRole('button', { name: 'Add a datum' }).click()
    await expect(page.getByRole('menuitem', { name: /^[A-C]$/ })).toHaveText(['B'])
  })

  test('the wing says how a bracket sits, and the bench shows both ways it is held', async ({ page }) => {
    await open(page)
    await toDrawing(page)
    await page.getByRole('tab', { name: /^Wing/ }).click()
    await expect(page.getByRole('group', { name: /the wing with three brackets/i })).toBeVisible()
    await toBench(page)
    await expect(page.getByText('Face A first, then B')).toBeVisible()
    await page.getByRole('button', { name: 'On the wing', exact: true }).click()
    await expect(page.getByText(/^Leaves ⌀11\.\d+ for the pin$/)).toBeVisible()
    await page.getByLabel(/^Side B/).fill('0')
    await expect(page.getByText('Leaves ⌀12 for the pin')).toBeVisible()
  })
})

test.describe('drawn in 3D', () => {
  test.use({ solid: true })
  for (const right of [false, true]) {
    test(`the hinge plays to the end where the pin ${right ? 'goes in' : 'does not'}`, async ({ page }) => {
      await open(page)
      if (right) {
        await toDrawing(page)
        await pick(page, 'B', 'C')
      }
      await send(page)
      await expect(page.locator('canvas')).toBeVisible()
      const rule = page.getByLabel('Move through the release')
      const most = Number(await rule.getAttribute('max'))
      for (const share of [0.1, 0.35, 0.5, 0.75, 0.98]) await rule.fill(String(Number((Math.floor((share * most) / 0.05) * 0.05).toFixed(2))))
      await expect(page.getByText(/^Cut open along the pin/)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    })
  }
})
