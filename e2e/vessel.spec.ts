import { expect, type Page } from '@playwright/test'
import { drawPosition, note, type PositionFrame, send, test, toBench, toDrawing } from './bench'

const open = async (page: Page) => {
  await page.goto('./#/p10-vessel-head')
  await expect(page.getByRole('heading', { name: 'Reactor vessel head', exact: true })).toBeVisible()
}
const right: PositionFrame = { count: '12', value: '2', projected: '240', datums: ['A', 'B', 'C'] }
const { projected: _, ...inside } = right

test.describe('puzzle 10, a head that comes down over its studs', () => {
  for (const [name, frame, title, words] of [
    ['a zone as high as the studs, measured from the bore, is the answer', right, 'The head is on', /just goes into the worst hole/],
    ['a zone inside the vessel lets the tips wander', inside, 'It hangs on the studs', /1 off where it leaves the face, and 5 off at its tip/],
    ['a zone as high as the head is thick is not enough', { ...right, projected: '160' }, 'It hangs on the studs', /misses by 2\./],
    ['measured from the outside, the lip stands on the edge', { ...right, datums: ['A', 'D', 'C'] }, 'It doesn’t reach its seat', /outside D is 1\.5 off from the bore/],
    ['a tighter zone is wasteful', { ...right, value: '1' }, 'Works, but wasteful', /of every 100/],
    ['no height is sent back', { ...right, projected: '0' }, 'Sent back', /./],
    ['nothing against turning is sent back', { ...right, datums: ['A', 'B'] }, 'Sent back', /not fully controlled/],
  ] as const satisfies readonly (readonly [string, PositionFrame, string, RegExp])[]) {
    test(name, async ({ page }) => {
      await open(page)
      await drawPosition(page, { ...frame, datums: [...frame.datums ?? []] })
      await send(page)
      await expect(note(page)).toContainText(title)
      await expect(note(page)).toContainText(words)
    })
  }

  test('the head and the reactor have drawings of their own', async ({ page }) => {
    await open(page)
    await toDrawing(page)
    await page.getByRole('tab', { name: /^Head/ }).click()
    await expect(page.locator('#sheet-view')).toContainText('12X ⌀68')
    await page.getByRole('tab', { name: /^Reactor/ }).click()
    await expect(page.getByRole('group', { name: /the reactor vessel with its head on/ })).toBeVisible()
  })

  test('the drawing keeps its place on a low screen, with every box of the frame filled', async ({ page }) => {
    await open(page)
    await drawPosition(page, right)
    // Letters are a little wider on some machines.
    await page.addStyleTag({ content: '.puzzle * { letter-spacing: 0.2px }' })
    for (const [width, height] of [[960, 600], [1024, 640], [1280, 600]] as const) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(150)
      await expect(page.locator('.page-view svg.drawing'), `${width} × ${height}`).toBeVisible()
    }
  })

  test.describe('with the 3D bench', () => {
    test.use({ solid: true })

    test('the zone can be raised and seen, and the head let down over the studs', async ({ page }) => {
      await open(page)
      await drawPosition(page, { ...right, projected: '100' })
      await toBench(page)
      await expect(page.getByText('⌀2 zone, 100 up')).toBeVisible()
      await page.getByRole('slider', { name: /^Height/ }).press('End')
      await expect(page.getByText('⌀2 zone, 300 up')).toBeVisible()
      await page.getByRole('slider', { name: /^Head/ }).fill('0')
      await expect(page.locator('.lens-caption')).toHaveText(/, 160 up$/)
      for (const [view, slider] of [['Outside D', 'Outside size'], ['Bore B', 'Bore lean'], ['Index C', 'Index size'], ['Face A', 'Thickness']] as const) {
        await page.getByRole('button', { name: view, exact: true }).click()
        await expect(page.getByRole('slider', { name: slider })).toBeVisible()
      }
      await page.getByRole('button', { name: 'Outside D', exact: true }).click()
      await expect(page.getByText('The studs stay')).toBeVisible()
    })

    for (const [name, datums, end] of [['into its seat', ['A', 'B', 'C'], 'Stud 1'], ['as far as it goes', ['A', 'D', 'C'], 'Lip']] as const) {
      test(`the film plays to the end, with the head ${name}`, async ({ page }) => {
        await open(page)
        await drawPosition(page, { ...right, datums: [...datums] })
        await send(page)
        await expect(page.locator('canvas')).toBeVisible()
        const rule = page.getByLabel('Move through the release')
        const most = Number(await rule.getAttribute('max'))
        for (const share of [0.1, 0.35, 0.5, 0.75, 0.98]) await rule.fill(String(Number((Math.floor((share * most) / 0.05) * 0.05).toFixed(2))))
        await expect(page.getByText(/^Cut open/)).toBeVisible()
        await expect(page.locator('.lens-caption')).toContainText(end)
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      })
    }
  })
})
