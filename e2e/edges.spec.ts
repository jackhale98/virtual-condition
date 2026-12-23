import { expect, type Page } from '@playwright/test'
import { note, send, test, toBench, toDrawing } from './bench'

type Frame = { value?: string; unequal?: string; datums?: string[]; diameter?: boolean }

/** Picks the edge itself. The middle of the box around a curve is not on the curve. */
async function pickEdge(page: Page) {
  const at = await page.locator('.target').evaluate((e: SVGPathElement) => {
    const point = e.getPointAtLength(e.getTotalLength() / 2).matrixTransform(e.getScreenCTM() ?? undefined)
    return { x: point.x, y: point.y }
  })
  await page.mouse.click(at.x, at.y)
}

async function draw(page: Page, { value = '0.4', unequal, datums = ['A', 'B', 'C'], diameter = false }: Frame) {
  await toDrawing(page)
  await page.getByRole('button', { name: 'Profile of a surface', exact: true }).click()
  await pickEdge(page)
  await page.getByLabel('Profile of a surface tolerance in mm').fill(value)
  if (diameter) await page.getByRole('button', { name: 'Diameter symbol' }).click()
  if (unequal !== undefined) {
    await page.getByRole('button', { name: 'Unequally disposed' }).click()
    await page.getByLabel(/^How much of the tolerance is outside/).fill(unequal)
  }
  for (const letter of datums) {
    await page.getByRole('button', { name: 'Add a datum' }).click()
    await page.getByRole('menuitem', { name: letter, exact: true }).click()
  }
}

const open = async (page: Page, puzzle: string, title: string) => {
  await page.goto(`./#/${puzzle}`)
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

test.describe('puzzle 13, two edges that must match', () => {
  test.beforeEach(async ({ page }) => { await open(page, 'p13-flush-edge', 'Flush edge') })

  test('the zone that uses all the room is the answer', async ({ page }) => {
    await draw(page, {})
    await send(page)
    await expect(note(page)).toContainText('They all match')
  })

  test('a zone twice as wide as it looks fails', async ({ page }) => {
    await draw(page, { value: '0.6' })
    await send(page)
    await expect(note(page)).toContainText('Fails by 0.1')
  })

  test('a tight zone matches, but scraps good parts', async ({ page }) => {
    await draw(page, { value: '0.2' })
    await send(page)
    await expect(note(page)).toContainText('Matches, but wasteful')
  })

  const sentBack: [string, Frame, RegExp][] = [
    ['no datum', { datums: [] }, /not fully controlled/],
    ['one datum short', { datums: ['A', 'B'] }, /not fully controlled/],
    ['a diameter symbol', { diameter: true }, /takes no diameter symbol/],
  ]
  for (const [name, frame, words] of sentBack) {
    test(`is sent back: ${name}`, async ({ page }) => {
      await draw(page, frame)
      await send(page)
      await expect(note(page)).toContainText('Sent back')
      await expect(note(page)).toContainText(words)
      await expect(page.locator('.red-ring')).toBeVisible()
    })
  }

  test('the bench says what each missing datum leaves loose', async ({ page }) => {
    await draw(page, { datums: ['A', 'B'] })
    await toBench(page)
    await expect(page.getByText('0.2 in or out')).toBeVisible()
    await expect(page.getByText('Can slide along B')).toBeVisible()
  })
})

test.describe('puzzle 14, an edge that must not stand proud', () => {
  test.beforeEach(async ({ page }) => { await open(page, 'p14-never-proud', 'Never proud') })

  test('all of the zone on the inside is the answer', async ({ page }) => {
    await draw(page, { unequal: '0' })
    await toBench(page)
    await expect(page.getByText('0 out, 0.4 in')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('They all match')
  })

  test('an equal zone of the same width stands proud', async ({ page }) => {
    await draw(page, {})
    await send(page)
    await expect(note(page)).toContainText('Fails by 0.2')
    // The share outside can be moved from the drawing without starting again.
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await toDrawing(page)
    await page.getByRole('button', { name: 'Unequally disposed' }).click()
    await page.getByLabel(/^How much of the tolerance is outside/).fill('0')
    await send(page)
    await expect(note(page)).toContainText('They all match')
  })

  test('more outside than the whole width is sent back', async ({ page }) => {
    await draw(page, { unequal: '0.5' })
    await send(page)
    await expect(note(page)).toContainText('Sent back')
    await expect(note(page)).toContainText(/after U/)
  })
})

test.describe('with the 3D bench', () => {
  test.use({ solid: true })

  test('the edge can be drawn, looked at from every side, released and fixed', async ({ page }) => {
    await open(page, 'p14-never-proud', 'Never proud')
    await draw(page, {})
    await toBench(page)
    await page.getByRole('slider', { name: /^Edge/ }).press('End')
    await expect(page.getByRole('slider', { name: /^Edge/ })).toHaveAttribute('aria-valuetext', /out$/)
    await page.getByRole('button', { name: 'Face A', exact: true }).click()
    await expect(page.getByText('Flat within 0.05')).toBeVisible()
    await page.getByRole('slider', { name: /^Thickness/ }).press('Home')
    await expect(page.getByRole('slider', { name: /^Thickness/ })).toHaveAttribute('aria-valuetext', /13\.85/)
    await page.getByRole('button', { name: 'Sides B, C', exact: true }).click()
    await expect(page.getByText('Square within 0.05')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('Fails by 0.2')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})
