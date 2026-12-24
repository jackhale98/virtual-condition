import { expect, type Page } from '@playwright/test'
import { drawFrame, note, send, test, toBench, toDrawing, typeSize } from './bench'

/** The switch between the two parts that are the player's. */
const which = (page: Page, name: RegExp) => page.getByRole('group', { name: 'What to work on' }).getByRole('button', { name })
const tab = (page: Page, name: RegExp) => page.getByRole('tab', { name })
const views = (page: Page) => page.getByRole('group', { name: /as made$/ })

/** Limits for the cells, and then a frame on the hole of the end plates. */
async function draw(page: Page, cells: [string, string], value: string, datums = ['A', 'D', 'C']) {
  await typeSize(page, cells, 'Thickness')
  await which(page, /^End plate/).click()
  await drawFrame(page, 'Position', { value, datums })
}

test.describe('puzzle 17, one length shared between fourteen parts', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./#/p17-battery-module')
    await expect(page.getByRole('heading', { name: 'Battery module' })).toBeVisible()
  })

  test('the cells keep what they need, and the two plates share the rest', async ({ page }) => {
    await draw(page, ['25.95', '26.05'], '0.3')
    await expect(which(page, /^Cell/)).toHaveText(/limits set/)
    await expect(which(page, /^End plate/)).toHaveText(/has a frame/)
    await send(page)
    await expect(note(page)).toContainText('The module charges')
    await expect(note(page)).toContainText('no good part is wasted')
  })

  test('holes measured from the outside keep the last cell out, and one try is enough to put it right', async ({ page }) => {
    await draw(page, ['25.95', '26.05'], '0.3', ['A', 'B', 'C'])
    await send(page)
    await expect(note(page)).toContainText('The last cell won’t go in')
    await expect(note(page)).toContainText('not measured from side D')
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await toDrawing(page)
    // It is still about the end plate, and the cells are as they were.
    await expect(tab(page, /^End plate/)).toHaveAttribute('aria-selected', 'true')
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await drawFrame(page, 'Position', { value: '0.3', datums: ['A', 'D', 'C'] })
    await send(page)
    await expect(note(page)).toContainText('The module charges')
  })

  test('thin cells rattle, and thick ones do not go in', async ({ page }) => {
    await draw(page, ['25.9', '26'], '0.3')
    await send(page)
    await expect(note(page)).toContainText('only 2 is allowed')
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await toDrawing(page)
    await which(page, /^Cell/).click()
    await page.getByLabel('Smallest size allowed').first().fill('26')
    await page.getByLabel('Largest size allowed').first().fill('26.1')
    await send(page)
    await expect(note(page)).toContainText('The last cell won’t go in')
  })

  test('cells held closer than anyone can make them are wasteful', async ({ page }) => {
    await draw(page, ['25.97', '26.03'], '0.3')
    await send(page)
    await expect(note(page)).toContainText('but it is wasteful')
    await expect(note(page)).toContainText('You allow 25.97 to 26.03')
  })

  test('a plate that is left out is sent back, with its own drawing on top', async ({ page }) => {
    await typeSize(page, ['25.95', '26.05'], 'Thickness')
    await expect(tab(page, /^Cell/)).toHaveAttribute('aria-selected', 'true')
    await send(page)
    await expect(note(page)).toContainText('Sent back')
    await expect(note(page)).toContainText(/end plate/)
    await toDrawing(page)
    await expect(tab(page, /^End plate/)).toHaveAttribute('aria-selected', 'true')
  })

  test('the drawing, the tools and the bench are always about the same part', async ({ page }) => {
    await tab(page, /^End plate/).click()
    await expect(which(page, /^End plate/)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByRole('button', { name: 'Position', exact: true })).toBeVisible()
    await which(page, /^Cell/).click()
    await expect(tab(page, /^Cell/)).toHaveAttribute('aria-selected', 'true')
    await toBench(page)
    await views(page).getByRole('button', { name: 'End plate', exact: true }).click()
    await expect(which(page, /^End plate/)).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('Loose bore')).toBeVisible()
    // The locked parts can be looked at without losing track of that.
    await toDrawing(page)
    await tab(page, /^Cooling plate/).click()
    await expect(which(page, /^End plate/)).toHaveAttribute('aria-pressed', 'true')
  })

  test('the module on the bench adds up what the rules say', async ({ page }) => {
    await draw(page, ['25.95', '26.05'], '0.3')
    await toBench(page)
    await views(page).getByRole('button', { name: 'Module', exact: true }).click()
    await expect(page.getByText('1 of room left')).toBeVisible()
    await page.getByRole('slider', { name: /^Every cell/ }).press('End')
    await expect(page.getByText('0.4 of room left')).toBeVisible()
    await page.getByRole('slider', { name: /^Hole to/ }).press('End')
    await expect(page.getByText('0.1 of room left')).toBeVisible()
    // On a smaller screen the tag only shows its first line until it is pressed.
    const shares = page.getByRole('button', { name: 'What each may be off by' })
    if (await shares.isVisible()) await shares.click()
    await expect(page.getByText('A cell: 0.05, twelve times.')).toBeVisible()
  })

  test('undo takes back the last change on whichever part it was, and both are still there after a reload', async ({ page }) => {
    await draw(page, ['25.95', '26.05'], '0.3')
    await which(page, /^Cell/).click()
    await page.getByLabel('Smallest size allowed').first().fill('25.9')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByLabel('Smallest size allowed').first()).toHaveValue('25.95')
    await page.reload()
    await toDrawing(page)
    await expect(which(page, /^End plate/)).toHaveText(/has a frame/)
    await send(page)
    await expect(note(page)).toContainText('The module charges')
  })
})
