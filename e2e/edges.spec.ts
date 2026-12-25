import { expect, type Page } from '@playwright/test'
import { note, send, test, toBench, toDrawing } from './bench'

/** Works on one of the two stretches of skin. Both of them have the frame that a colleague drew. */
async function pick(page: Page, stretch: 'Front' | 'Rear') {
  await toDrawing(page)
  await page.getByRole('button', { name: new RegExp(`^${stretch}`) }).click()
}

/** How much of the tolerance is above the true profile, after Ⓤ. */
async function outside(page: Page, stretch: 'Front' | 'Rear', share: string) {
  await pick(page, stretch)
  const moved = page.getByRole('button', { name: 'Unequally disposed', exact: true })
  if (await moved.getAttribute('aria-pressed') !== 'true') await moved.click()
  await page.getByLabel(/^How much of the tolerance is outside/).fill(share)
}

const value = (page: Page) => page.getByLabel('Profile of a surface tolerance in mm')
const fix = (page: Page) => page.getByRole('button', { name: 'Fix the drawing' }).click()

const open = async (page: Page) => {
  await page.goto('./#/p13-wing-panel')
  await expect(page.getByRole('heading', { name: 'Wing access panel' })).toBeVisible()
}

test.describe('puzzle 13, a panel in the skin of a wing', () => {
  test.beforeEach(async ({ page }) => { await open(page) })

  test('each stretch moved its own way is the answer', async ({ page }) => {
    await outside(page, 'Front', '0.3')
    await outside(page, 'Rear', '0.7')
    await toBench(page)
    await expect(page.getByText('K ↔ L: 0.7 up, 0.3 down')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('The yarn lies flat')
    await expect(note(page)).toContainText('no good panel is wasted')
  })

  test('it starts as the colleague drew it, which fails at both edges, and one of them put right is not enough', async ({ page }) => {
    await send(page)
    await expect(note(page)).toContainText('The yarn flutters')
    await expect(note(page)).toContainText('At its front edge the panel stands 0.6 above the wing')
    await expect(note(page)).toContainText('At its rear edge the panel lies 0.6 below the wing')
    await fix(page)
    await outside(page, 'Front', '0.3')
    await send(page)
    await expect(note(page)).toContainText('The yarn flutters')
    await expect(note(page)).not.toContainText('front edge')
    await expect(note(page)).toContainText('At its rear edge')
  })

  test('narrower zones are safe, but scrap good panels', async ({ page }) => {
    for (const stretch of ['Front', 'Rear'] as const) { await pick(page, stretch); await value(page).fill('0.6') }
    await send(page)
    await expect(note(page)).toContainText('it is wasteful')
    await expect(note(page)).toContainText('you allow only 0.3')
  })

  test('on a low screen the drawing keeps its place and no number is cut off, with every box of the frame filled', async ({ page }) => {
    await outside(page, 'Front', '0.125')
    await value(page).fill('0.875')
    // Letters are a little wider on some machines.
    await page.addStyleTag({ content: '.puzzle * { letter-spacing: 0.2px }' })
    for (const [width, height] of [[960, 600], [960, 660], [1024, 640], [1280, 600]] as const) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(150)
      await expect(page.locator('.page-view svg.drawing'), `${width} × ${height}`).toBeVisible()
      const cut = await page.locator('.frame-editor input, .readout input').evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).map((e) => (e as HTMLInputElement).value))
      expect([width, height, cut]).toEqual([width, height, []])
    }
  })

  test('the sheets of the wing and of the air say what the panel has to do', async ({ page }) => {
    await toDrawing(page)
    await page.getByRole('tab', { name: /^Wing/ }).click()
    await expect(page.locator('#sheet-view svg.drawing')).toBeVisible()
    await page.getByRole('tab', { name: /^Air/ }).click()
    await expect(page.locator('#sheet-view')).toContainText('0.4')
    await expect(page.locator('#sheet-view')).toContainText('0.8')
  })

  test('is sent back without its datums, for more outside than there is, and without a frame on one stretch', async ({ page }) => {
    await outside(page, 'Front', '1.3')
    await send(page)
    await expect(note(page)).toContainText('Sent back')
    await expect(note(page)).toContainText(/after U/)
    await outside(page, 'Front', '0.3')
    await pick(page, 'Rear')
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await toBench(page)
    await expect(page.getByText('Nothing holds K ↔ L')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('not fully controlled')
    await expect(page.locator('.red-ring')).toBeVisible()
    // The frame can be drawn again, on the surface itself.
    await toDrawing(page)
    await page.getByRole('button', { name: 'Profile of a surface', exact: true }).click()
    const at = await page.locator('.target').last().evaluate((e: SVGPathElement) => {
      const point = e.getPointAtLength(e.getTotalLength() / 2).matrixTransform(e.getScreenCTM() ?? undefined)
      return { x: point.x, y: point.y }
    })
    await page.mouse.click(at.x, at.y)
    await value(page).fill('1')
    await toBench(page)
    await expect(page.getByText('Held to nothing')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('not fully controlled')
  })
})

test.describe('with the 3D bench', () => {
  test.use({ solid: true })

  test('the panel can be looked at in every view, flown and fixed', async ({ page }) => {
    await open(page)
    await toBench(page)
    const edge = page.getByRole('slider', { name: /^Front edge/ })
    await edge.press('End')
    await expect(edge).toHaveAttribute('aria-valuetext', '0.50 up')
    await page.getByRole('button', { name: 'K ↔ L', exact: true }).click()
    await page.getByRole('slider', { name: /^Rear edge/ }).press('Home')
    await expect(page.getByRole('slider', { name: /^Rear edge/ })).toHaveAttribute('aria-valuetext', '0.50 down')
    await page.getByRole('button', { name: 'A, B, C', exact: true }).click()
    await expect(page.getByText('A is flat within 0.05')).toBeVisible()
    await page.getByRole('button', { name: 'The rest', exact: true }).click()
    await page.getByRole('slider', { name: /^Width/ }).press('Home')
    await expect(page.getByRole('slider', { name: /^Width/ })).toHaveAttribute('aria-valuetext', /149\.6/)
    await send(page)
    await expect(note(page)).toContainText('The yarn flutters')
    await page.getByLabel('Move through the release').press('End')
    await expect(page.getByText(/^Cut open along the air/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    await fix(page)
    await expect(page.getByRole('button', { name: 'Send to the shop' })).toBeVisible()
  })
})
