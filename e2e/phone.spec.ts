import { expect, type Locator, type Page } from '@playwright/test'
import { test, toBench } from './bench'

/** What a thumb does on a phone that is scrolled, and what the browser does by itself. */
test.describe('scrolling on a phone', () => {
  test.skip(({ viewport }) => viewport?.width !== 390, 'Only a phone scrolls the whole page.')

  const [HIGH, BAR] = [744, 100]
  const spec = (id: string) => `./#/${id}`

  /** Hides the bar of the browser, which makes the page taller without anybody asking for it, or shows it again. */
  async function bar(page: Page, shown: boolean) {
    const phone = await page.context().newCDPSession(page)
    await page.setViewportSize({ width: 390, height: shown ? HIGH : HIGH + BAR })
    await phone.send('Emulation.setSmallViewportHeightDifferenceOverride', { difference: shown ? 0 : BAR })
    await page.waitForTimeout(250)
  }

  async function swipe(page: Page, on: Locator, [dx, dy]: readonly [number, number]) {
    await on.evaluate((e) => { e.scrollIntoView({ block: 'center' }) })
    await page.waitForTimeout(150)
    const box = await on.boundingBox()
    if (!box) throw new Error('Nothing to put a thumb on')
    const phone = await page.context().newCDPSession(page)
    const [x, y] = [box.x + box.width * 0.7, box.y + box.height / 2]
    await phone.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 10; i++) {
      await phone.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 10, y: y + (dy * i) / 10 }] })
      await page.waitForTimeout(16)
    }
    await phone.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await page.waitForTimeout(400)
  }

  /** Where every word and line on the sheet is, inside the sheet. */
  const placed = (page: Page, sheet: string) => page.locator(sheet).evaluate((view) => {
    const from = view.getBoundingClientRect()
    return [...view.querySelectorAll('text, path, rect, circle, canvas, .lens, .tag')].map((e) => { const at = e.getBoundingClientRect(); return [at.x - from.x, at.y - from.y, at.width, at.height].map(Math.round).join(' ') })
  })

  const values = (page: Page) => page.getByRole('slider').evaluateAll((all) => all.map((e) => (e as HTMLInputElement).value))

  for (const [list, id] of [['drafts', 'p13-wing-panel'], ['', 'p08-dowel-cover']] as const) {
    test(`${id} opens at its drawing, and the list is still where it was`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: HIGH })
      await page.goto(spec(list))
      // The list is a little longer or shorter in the letters that come first.
      await page.evaluate(async () => { await document.fonts.ready })
      const link = page.locator(`a[href="#/${id}"]`).first()
      await link.evaluate((e) => { e.scrollIntoView({ block: 'center' }) })
      const before = await page.evaluate(() => scrollY)
      expect(before).toBeGreaterThan(300)
      await link.tap()
      const drawing = page.locator('.page-view svg.drawing')
      await expect(drawing).toBeVisible()
      expect(await page.evaluate(() => scrollY)).toBe(0)
      await expect(drawing).toBeInViewport({ ratio: 1 })
      await page.goBack()
      await expect(link).toBeVisible()
      expect(await page.evaluate(() => scrollY)).toBe(before)
    })
  }

  test('nothing on the sheet moves when the bar of the browser hides', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: HIGH })
    await page.goto(spec('p13-wing-panel'))
    await expect(page.locator('.page-view svg.drawing')).toBeVisible()
    const before = await placed(page, '.page-view')
    expect(before.length).toBeGreaterThan(30)
    await bar(page, false)
    expect(await placed(page, '.page-view')).toEqual(before)
  })

  test('nor on a sheet that is made larger', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: HIGH })
    await page.goto(spec('p13-wing-panel'))
    await page.getByRole('button', { name: 'Make the drawing larger' }).tap()
    await page.waitForTimeout(150)
    const before = await placed(page, '.page-view')
    await bar(page, false)
    expect(await placed(page, '.page-view')).toEqual(before)
  })

  test.describe('with the 3D bench', () => {
    test.use({ solid: true })

    test('nor on the bench, nor on the example of a handbook page', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: HIGH })
      await page.goto(spec('p13-wing-panel'))
      await toBench(page)
      await expect(page.locator('.lens')).toBeVisible()
      await page.waitForTimeout(300)
      const bench = await placed(page, '.bench')
      await bar(page, false)
      expect(await placed(page, '.bench')).toEqual(bench)
      await bar(page, true)
      await page.goto(spec('handbook/profile-between-points'))
      const stage = page.locator('.example-stage')
      await expect(stage).toBeVisible()
      const high = (await stage.boundingBox())?.height
      await bar(page, false)
      expect((await stage.boundingBox())?.height).toBe(high)
    })

    test('a thumb that starts on a slider, on the lens or on the bench scrolls, and changes nothing', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: HIGH })
      await page.goto(spec('p13-wing-panel'))
      await toBench(page)
      const [lens, was] = [page.locator('.lens button'), await values(page)]
      await expect(lens).toBeVisible()
      const at = await lens.getAttribute('aria-label')
      for (const on of [page.getByRole('slider', { name: /^Profile tolerance/ }), page.getByRole('slider', { name: /^Front edge/ }), lens, page.locator('.bench canvas').first()]) {
        // Up where there is still something below, and otherwise down.
        await on.evaluate((e) => { e.scrollIntoView({ block: 'center' }) })
        const before = await page.evaluate(() => scrollY)
        const up = before < await page.evaluate(() => (document.documentElement.scrollHeight - innerHeight) / 2)
        await swipe(page, on, [6, up ? -140 : 140])
        const moved = await page.evaluate(() => scrollY) - before
        expect(up ? moved : -moved).toBeGreaterThan(60)
        expect(await values(page)).toEqual(was)
        expect(await lens.getAttribute('aria-label')).toBe(at)
      }
    })

    test('the film stays where it is while the page is scrolled past it', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: HIGH })
      await page.goto(spec('p13-wing-panel'))
      await page.getByRole('button', { name: 'Send to the shop' }).tap()
      const film = page.getByLabel('Move through the release')
      const [time, before] = [await film.inputValue(), await film.evaluate((e) => { e.scrollIntoView({ block: 'center' }); return scrollY })]
      await swipe(page, film, [6, 140])
      expect(await page.evaluate(() => scrollY)).toBeLessThan(before - 60)
      expect(await film.inputValue()).toBe(time)
      await swipe(page, film, [-120, 5])
      expect(Number(await film.inputValue())).toBeLessThan(Number(time))
    })

    test('a thumb that goes along a slider still moves it, and the lens too', async ({ page }) => {
      await page.setViewportSize({ width: 390, height: HIGH })
      await page.goto(spec('p13-wing-panel'))
      await toBench(page)
      const [edge, lens] = [page.getByRole('slider', { name: /^Front edge/ }), page.locator('.lens')]
      await expect(lens).toBeVisible()
      const [value, place] = [await edge.inputValue(), await lens.getAttribute('style')]
      await swipe(page, edge, [-120, 5])
      const less = Number(await edge.inputValue())
      expect(less).toBeLessThan(Number(value))
      const size = await edge.boundingBox()
      await edge.tap({ position: { x: (size?.width ?? 0) * 0.9, y: 40 } })
      expect(Number(await edge.inputValue())).toBeGreaterThan(less)
      await swipe(page, lens.locator('button'), [-150, 5])
      expect(await lens.getAttribute('style')).not.toBe(place)
    })
  })
})
