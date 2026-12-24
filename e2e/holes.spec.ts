import { expect, type Page } from '@playwright/test'
import { drawPosition as draw, note, type PositionFrame, send, test, toBench, toDrawing } from './bench'

const open = async (page: Page, puzzle: string, title: string) => {
  await page.goto(`./#/${puzzle}`)
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}

type Try = [name: string, frame: PositionFrame, title: string, words: RegExp]

/** Draws each answer, sends it, and reads what the shop wrote back. */
function tries(puzzle: string, title: string, list: Try[]) {
  for (const [name, frame, head, words] of list) {
    test(name, async ({ page }) => {
      await open(page, puzzle, title)
      await draw(page, frame)
      await send(page)
      await expect(note(page)).toContainText(head)
      await expect(note(page)).toContainText(words)
    })
  }
}

test.describe('puzzle 7, a bore that has to follow the other one', () => {
  const open7 = (page: Page) => open(page, 'p07-robot-wrist', 'Robot wrist')
  tries('p07-robot-wrist', 'Robot wrist', [
    ['measured from the other bore, with its lean, is the answer', { value: '0.1', datums: ['D', 'A', 'B'] }, 'They all run', /./],
    ['measured from the edges, the gears bind', { value: '0.08', datums: ['A', 'B', 'C'] }, 'The gears bind', /39\.86/],
    ['too wide, and they rattle', { value: '0.12', datums: ['D', 'A', 'B'] }, 'The gears rattle', /40\.06/],
    ['a zone that is tighter than it has to be is wasteful', { value: '0.04', datums: ['A', 'D', 'B'] }, 'Good, but wasteful', /of every 100/],
    ['nothing against turning is sent back', { value: '0.08', datums: ['A', 'D'] }, 'Sent back', /not fully controlled/],
  ])

  test('the gears have a drawing of their own, and it says what they need', async ({ page }) => {
    await open7(page)
    await toDrawing(page)
    await page.getByRole('tab', { name: /^Gears/ }).click()
    await expect(page.getByRole('group', { name: /two gears with 15 and 25 teeth/ })).toContainText('40 ±0.05')
    await page.getByRole('tab', { name: /^Wrist housing/ }).click()
    await expect(page.getByRole('group', { name: /two gears/ })).toHaveCount(0)
  })

  test('the bench says what the bore is measured from', async ({ page }) => {
    await open7(page)
    await draw(page, { value: '0.08', datums: ['A', 'D'] })
    await toBench(page)
    await expect(page.getByText('Can swing around D')).toBeVisible()
    await toDrawing(page)
    await page.getByRole('button', { name: 'Add a datum' }).click()
    await page.getByRole('menuitem', { name: 'B', exact: true }).click()
    await toBench(page)
    await expect(page.getByText('Follows bore D')).toBeVisible()
  })

  test.describe('with the 3D bench', () => {
    test.use({ solid: true })

    test('every view opens, and the gears can be watched while they run loose', async ({ page }) => {
      await open7(page)
      await toBench(page)
      for (const [view, slider] of [['Lean', 'Bore lean'], ['Bore D', 'Bore D position'], ['Face A', 'Thickness'], ['Sides B, C', 'Side B'], ['Outline', 'Outline']] as const) {
        await page.getByRole('button', { name: view, exact: true }).click()
        await expect(page.getByRole('slider', { name: slider })).toBeVisible()
      }
      await draw(page, { value: '0.12', datums: ['D', 'A', 'B'] })
      await send(page)
      await expect(note(page)).toContainText('The gears rattle')
      await expect(page.locator('.lens-caption')).toHaveText('Your bore: 40.06 apart')
      await page.getByRole('button', { name: 'Run it' }).press('Enter')
      await expect(page.locator('.lens-caption')).toHaveText('The teeth: too much play')
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    })
  })
})

test('the drawing can have the whole screen, and a frame can be drawn there', async ({ page }) => {
  await open(page, 'p07-robot-wrist', 'Robot wrist')
  const sheet = page.locator('#sheet-view svg')
  const before = await sheet.boundingBox()
  await page.getByRole('button', { name: 'Make the drawing larger' }).click()
  await expect(page.getByRole('button', { name: 'Make the drawing smaller' })).toBeVisible()
  const after = await sheet.boundingBox()
  expect((after?.width ?? 0) * (after?.height ?? 0)).toBeGreaterThan(1.4 * (before?.width ?? 0) * (before?.height ?? 0))
  await draw(page, { value: '0.1', datums: ['D', 'A', 'B'] })
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Make the drawing larger' })).toBeVisible()
  await send(page)
  await expect(note(page)).toContainText('They all run')
})

test.describe('puzzle 9, bolts through two plates', () => {
  tries('p09-bolted-plates', 'Bolted plates', [
    ['each plate can have all of the clearance', { count: '4', value: '0.5', modifier: 'M' }, 'They all', /./],
    ['sharing the clearance between the plates is wasteful', { count: '4', value: '0.25', modifier: 'M' }, 'wasteful', /of (every )?100/],
    ['a miss of 0.001 still fails', { count: '4', value: '0.501', modifier: 'M' }, 'Fails by 0.001', /./],
    ['no count is sent back', { value: '0.5', modifier: 'M' }, 'Sent back', /covers 1 of 4/],
  ])
})

test.describe('puzzle 10, screws that go where the threads point', () => {
  const frame = { count: '4', value: '0.3', datums: ['A', 'B', 'C'] }
  tries('p10-tapped-base', 'Tapped base', [
    ['a zone that stands in the cover is the answer', { ...frame, projected: '12' }, 'They all fit', /just touch the worst cover/],
    ['a zone inside the base lets the screws lean too far', frame, 'Fails by 0.45', /0\.375 off at the top/],
    ['a tighter zone inside the base is wasteful', { ...frame, value: '0.12' }, 'wasteful', /of every 100/],
    ['no height is sent back', { ...frame, projected: '0' }, 'Sent back', /./],
  ])
})

test.describe('puzzle 11, size and position together', () => {
  tries('p11-room-to-drill', 'Room to drill', [
    ['zero at MMC with the size opened up is the answer', { count: '4', size: ['10.1', '10.5'], value: '0', modifier: 'M' }, 'They all', /./],
    ['a fixed split between size and position is wasteful', { count: '4', size: ['10.2', '10.5'], value: '0.1', modifier: 'M' }, 'wasteful', /of (every )?100/],
    ['holes that are too large let the cover move too far', { count: '4', size: ['10.1', '10.6'], value: '0', modifier: 'M' }, 'by 0.1', /./],
    ['zero without a modifier is sent back', { count: '4', size: ['10.1', '10.5'], value: '0' }, 'Sent back', /zero/i],
  ])
})

test.describe('puzzle 12, a wall that must stay thick enough', () => {
  tries('p12-thin-wall', 'Thin wall', [
    ['LMC protects the wall and wastes nothing', { value: '0.6', modifier: 'L' }, 'They all work', /exactly what is needed/],
    ['MMC gives the bonus where the wall is thinnest', { value: '0.6', modifier: 'M' }, 'Fails by 0.1', /That leaves a wall of 3\.5/],
    ['a fixed zone works, but scraps good nozzles', { value: '0.6' }, 'Good, but wasteful', /of every 100/],
    ['the shoulder alone does not place it', { value: '0.6', modifier: 'L', datums: ['B'] }, 'Sent back', /not fully controlled/],
  ])
})

test.describe('with the 3D bench', () => {
  test.use({ solid: true })

  test('the lens moves the way the bench does, from any side', async ({ page }) => {
    await open(page, 'p07-robot-wrist', 'Robot wrist')
    await toBench(page)
    const rule = page.getByRole('slider', { name: 'Bore position' })
    /** Where the top of the bore is on the bench, and in the glass. */
    const places = async (share: string) => {
      await rule.fill(share)
      await expect(rule).toHaveValue(share)
      await page.evaluate(() => new Promise((done) => { requestAnimationFrame(() => { requestAnimationFrame(done) }) }))
      return page.evaluate(() => ['.strings .knot', '.lens .axis', '.lens .cross'].map((name) => {
        const { x, y, width, height } = document.querySelector(name)?.getBoundingClientRect() ?? new DOMRect()
        return [x + width / 2, y + height / 2] as const
      }))
    }
    const ratio = async () => {
      const [from, to] = [await places('0'), await places('1')]
      const moved = (i: number, k: 0 | 1) => (to[i]?.[k] ?? 0) - (from[i]?.[k] ?? 0)
      // The glass is seen from straight above, so there things move further up and down than on the bench, but never the other way.
      expect(Math.sign(moved(1, 1))).toBe(Math.sign(moved(0, 1)))
      return (moved(1, 0) - moved(2, 0)) / moved(0, 0)
    }
    const turn = async (by: number) => {
      const box = await page.getByRole('img', { name: /what it goes on, on the bench/ }).boundingBox()
      const [x, y] = [(box?.x ?? 0) + (box?.width ?? 0) * 0.62, (box?.y ?? 0) + 40]
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + by, y, { steps: 4 })
      await page.mouse.up()
    }
    await turn(90)
    const right = await ratio()
    await turn(-180)
    expect(right).toBeGreaterThan(1)
    expect(await ratio()).toBeCloseTo(right, 1)
  })

  test('the lens shows the side that a rule is changing', async ({ page }) => {
    await open(page, 'p07-robot-wrist', 'Robot wrist')
    await toBench(page)
    await page.getByRole('button', { name: 'Sides B, C' }).click()
    const glass = page.locator('.lens canvas')
    await expect(page.locator('.lens-caption')).toHaveText('Side B: 0.050')
    const picture = () => glass.evaluate((c: HTMLCanvasElement) => c.toDataURL())
    const before = await picture()
    await page.getByRole('slider', { name: /^Side B/ }).press('Home')
    await expect(page.locator('.lens-caption')).toHaveText('Side B: 0.000')
    await expect.poll(picture).not.toBe(before)
    await page.getByRole('button', { name: /^Magnifying lens/ }).click()
    await expect(page.locator('.lens-caption')).toHaveText('Side C: 0.050')
    await page.getByRole('button', { name: 'Place', exact: true }).click()
    await expect(glass).toHaveCount(0)
  })

  test('a bore can be looked at from every side, released and fixed', async ({ page }) => {
    await open(page, 'p12-thin-wall', 'Thin wall')
    await toBench(page)
    await expect(page.getByText('Loose bore')).toBeVisible()
    await draw(page, { value: '0.6', modifier: 'L' })
    await toBench(page)
    await page.getByRole('slider', { name: 'Bore size' }).press('End')
    await expect(page.getByText('Never past ⌀14.8')).toBeVisible()
    for (const [view, slider] of [['Lean', 'Bore lean'], ['Boss', 'Boss size'], ['Flange', 'Flange size']] as const) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await expect(page.getByRole('slider', { name: slider })).toBeVisible()
    }
    await send(page)
    await expect(note(page)).toContainText('They all work')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })

  test('a projected zone can be raised and seen, and every row of the drawing stays in sight', async ({ page }) => {
    await open(page, 'p10-tapped-base', 'Tapped base')
    await draw(page, { count: '4', value: '0.3', projected: '5', datums: ['A', 'B', 'C'] })
    await expect(page.getByRole('img', { name: /drawing/i }).or(page.locator('#sheet-view svg')).first()).toBeVisible()
    await toBench(page)
    await expect(page.getByText('⌀0.3 zone, 5 up')).toBeVisible()
    await page.getByRole('slider', { name: /^Height/ }).press('End')
    await expect(page.getByText('⌀0.3 zone, 24 up')).toBeVisible()
    for (const [view, slider] of [['Face A', 'Thickness'], ['Sides B, C', 'Side B'], ['Outline', 'Outline']] as const) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await expect(page.getByRole('slider', { name: slider })).toBeVisible()
    }
    await send(page)
    await expect(note(page)).toContainText('wasteful')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })

  test('the player can set the hole size, and see the play it leaves', async ({ page }) => {
    await open(page, 'p11-room-to-drill', 'Room to drill')
    await draw(page, { count: '4', size: ['10.1', '10.6'], value: '0', modifier: 'M' })
    await toBench(page)
    await page.getByRole('slider', { name: 'Hole size' }).press('End')
    await expect(page.getByRole('slider', { name: 'Hole size' })).toHaveAttribute('aria-valuetext', /10\.6/)
    await send(page)
    await expect(note(page)).toContainText('by 0.1')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})
