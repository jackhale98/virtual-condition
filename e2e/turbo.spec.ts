import { expect, type Page } from '@playwright/test'
import { drawFrame, type Frame, note, send, test, toBench, toDrawing } from './bench'

/** The switch between the three parts that are the player's. */
const which = (page: Page, name: RegExp) => page.getByRole('group', { name: 'What to work on' }).getByRole('button', { name })
const tab = (page: Page, name: RegExp) => page.getByRole('tab', { name })
const view = (page: Page, name: string) => page.getByRole('group', { name: /as made$/ }).getByRole('button', { name, exact: true })

/** What a frame is attached to has the name of the surface in it, as there are three. */
const on = /^Size (dimension|of the)/
const wheel = (page: Page, value = '0.1') => drawFrame(page, 'Circular runout', { value, on, diameter: false, datums: ['A-B'] })
async function housing(page: Page, frame: Partial<Frame> = {}) { await toDrawing(page); await which(page, /^Housing/).click(); await drawFrame(page, 'Position', { on, value: '0.25', datums: ['C'], ...frame }) }
async function cover(page: Page, frame: Partial<Frame> = {}) { await toDrawing(page); await which(page, /^Cover/).click(); await drawFrame(page, 'Position', { on, value: '0.15', datums: ['A', 'B'], ...frame }) }

test.describe('puzzle 18, one gap shared between three parts', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./#/p18-turbocharger')
    await expect(page.getByRole('heading', { name: 'Turbocharger' })).toBeVisible()
  })

  test('it makes boost when every part is measured from what centers it', async ({ page }) => {
    await wheel(page)
    await housing(page)
    await cover(page)
    for (const name of [/^Rotor/, /^Housing/, /^Cover/]) await expect(which(page, name)).toHaveText(/has a frame/)
    await send(page)
    await expect(note(page)).toContainText('stays between 0.1 and 0.9')
    await expect(note(page)).toContainText('no good part is wasted')
  })

  test('the same letters on both housings let the blades touch, and one try is enough to put it right', async ({ page }) => {
    await wheel(page)
    await cover(page)
    await housing(page, { datums: ['A', 'B'] })
    await send(page)
    await expect(note(page)).toContainText('The blades touch')
    await expect(note(page)).toContainText('not measured from the bearing bore')
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await toDrawing(page)
    // It is still about the housing, and the others are as they were.
    await expect(tab(page, /^Housing/)).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await drawFrame(page, 'Position', { on, value: '0.25', datums: ['C'] })
    await send(page)
    await expect(note(page)).toContainText('stays between 0.1 and 0.9')
  })

  test('a bonus on the throat costs the boost', async ({ page }) => {
    await wheel(page)
    await housing(page)
    await cover(page, { modifier: 'M' })
    await send(page)
    await expect(note(page)).toContainText('There is no boost')
    await expect(note(page)).toContainText('0.05 further off')
  })

  test('the same share for all three is wasteful, and the bin shows a part that says why', async ({ page }) => {
    await wheel(page, '0.166')
    await housing(page, { value: '0.166' })
    await cover(page, { value: '0.166' })
    await send(page)
    await expect(note(page)).toContainText('but it is wasteful')
    await expect(note(page)).toContainText('You allow 0.083')
  })

  test('concentricity is sent back, and the note says what became of it', async ({ page }) => {
    await wheel(page)
    await toDrawing(page)
    await which(page, /^Housing/).click()
    await drawFrame(page, 'Concentricity', { on, value: '0.25', datums: ['C'] })
    await cover(page)
    await send(page)
    await expect(note(page)).toContainText('Sent back')
    await expect(note(page)).toContainText(/removed in the 2018 edition/)
    await expect(note(page).getByText('Read about concentricity')).toBeVisible()
  })

  test('a part that is left out is sent back, with its own drawing on top', async ({ page }) => {
    await wheel(page)
    await cover(page)
    await send(page)
    await expect(note(page)).toContainText('Sent back')
    await expect(note(page)).toContainText(/housing/)
    await toDrawing(page)
    await expect(tab(page, /^Housing/)).toHaveAttribute('aria-selected', 'true')
  })

  test('the bench shows the gap that the rules add up to, and the zone that goes along with the bore', async ({ page }) => {
    await wheel(page)
    await housing(page, { datums: ['A', 'B'] })
    await toBench(page)
    await view(page, 'Turbo').click()
    await expect(page.getByText('The throat could be anywhere')).toBeVisible()
    await cover(page)
    await toBench(page)
    await view(page, 'Turbo').click()
    await page.getByRole('slider', { name: /^Spigot/ }).press('End')
    await page.getByRole('slider', { name: /^Bore/ }).press('Home')
    await page.getByRole('slider', { name: /^Throat/ }).press('End')
    await page.getByRole('slider', { name: /^Wheel/ }).press('End')
    // 0.5, less play 0.05, spigot 0.125, bore 0.15, room around the spigot 0.035, throat 0.075 and wheel 0.05.
    await expect(page.getByText('Gap 0.015 to 0.985')).toBeVisible()
    // Every view goes with the drawing of its part.
    await view(page, 'Housing').click()
    await expect(page.getByText('Zone ⌀0.25 around B')).toBeVisible()
    await expect(which(page, /^Housing/)).toHaveAttribute('aria-pressed', 'true')
  })

  test.describe('with the 3D bench', () => {
    test.use({ solid: true })

    test('every view opens, and nothing on the bench breaks while there is no frame', async ({ page }) => {
      await toBench(page)
      for (const [name, slider] of [['Housing', /^Off its axis/], ['Cover', /^Off its axis/], ['Bore C', /^Off its axis/], ['Inlet C', /^Off its axis/], ['Rest', /^Rotor/], ['Turbo', /^Wheel/], ['Rotor', /^Wobble/]] as const) {
        await view(page, name).click()
        await expect(page.getByRole('slider', { name: slider })).toBeVisible()
      }
      await expect(page.locator('canvas')).toBeVisible()
    })

    for (const [name, throat, end] of [['with boost', '0.15', '0.1 at its narrowest'], ['with sparks', '0.5', 'the blades touch'], ['into the bin', '0.05', /off, 0\.025 allowed$/]] as const) {
      test(`the film plays to the end, ${name}`, async ({ page }) => {
        await wheel(page)
        await housing(page)
        await cover(page, { value: throat })
        await send(page)
        await expect(page.locator('canvas')).toBeVisible()
        const rule = page.getByLabel('Move through the release')
        const most = Number(await rule.getAttribute('max'))
        for (const share of [0.1, 0.35, 0.5, 0.75, 0.98]) await rule.fill(String(Number((Math.floor((share * most) / 0.05) * 0.05).toFixed(2))))
        await expect(page.locator('.lens-caption')).toContainText(end)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      })
    }
  })
})
