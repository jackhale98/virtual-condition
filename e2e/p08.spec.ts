import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type Page, test as base } from '@playwright/test'
import { without3D } from './without-3d'

/**
 * Fails a test that leaves an error in the console, whatever else it checks. Tests that only follow the
 * rules of the game switch the 3D off, since drawing it without a graphics card takes most of their time.
 */
const test = base.extend<{ quiet: undefined; solid: boolean }>({
  solid: [false, { option: true }],
  quiet: [async ({ page, solid }, use) => {
    const problems: string[] = []
    page.on('pageerror', (e) => problems.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error' && (solid || !/WebGL/i.test(m.text()))) problems.push(m.text()) })
    if (!solid) await without3D(page)
    await use(undefined)
    expect(problems).toEqual([])
  }, { auto: true }],
})

type Frame = { count?: string; value?: string; diameter?: boolean; modifier?: 'M' | 'L'; datums?: string[]; on?: RegExp }

const toDrawing = async (page: Page) => {
  const tab = page.getByRole('button', { name: 'Drawing', exact: true })
  if (await tab.isVisible()) await tab.click()
}

async function draw(page: Page, { count = '4', value = '0.2', diameter = true, modifier, datums = ['A'], on = /^Size dimension/ }: Frame) {
  await toDrawing(page)
  if (count) await page.getByLabel(/^How many holes/).fill(count)
  await page.getByRole('button', { name: 'Position', exact: true }).click()
  await page.getByRole('button', { name: on }).click()
  await page.getByLabel('Position tolerance in mm').fill(value)
  if (diameter) await page.getByRole('button', { name: 'Diameter symbol' }).click()
  if (modifier) {
    await page.getByRole('button', { name: /^Material condition/ }).click()
    await page.getByRole('menuitemradio', { name: modifier === 'M' ? 'At MMC' : 'At LMC' }).click()
  }
  for (const letter of datums) {
    await page.getByRole('button', { name: 'Add a datum' }).click()
    await page.getByRole('menuitem', { name: letter, exact: true }).click()
  }
}
const send = (page: Page) => page.getByRole('button', { name: 'Send to the shop' }).click()
const note = (page: Page) => page.getByRole('status').filter({ has: page.getByRole('heading') })

test.beforeEach(async ({ page }) => {
  await page.goto('./#/p08-dowel-cover')
  await expect(page.getByRole('heading', { name: 'Dowel cover' })).toBeVisible()
})

test('a miss of 0.001 still fails', async ({ page }) => {
  await draw(page, { modifier: 'M', value: '0.201' })
  await send(page)
  await expect(note(page)).toContainText('Fails by 0.001')
})

test('without MMC it fits but scraps good covers', async ({ page }) => {
  await draw(page, {})
  await send(page)
  await expect(note(page)).toContainText('Fits, but wasteful')
  await expect(note(page)).toContainText('93 of 100')
})

const sentBack: [string, Frame, RegExp][] = [
  ['no count', { modifier: 'M', count: '' }, /covers 1 of 4/],
  ['too many holes', { modifier: 'M', count: '6' }, /covers 6 of 4/],
  ['no datum', { modifier: 'M', datums: [] }, /not fully controlled/],
  ['no diameter symbol', { modifier: 'M', diameter: false }, /two parallel planes/],
  ['zero without a modifier', { value: '0' }, /zero/i],
  ['the frame on the surface', { modifier: 'M', on: /^Surface of a hole/ }, /surface|size/i],
]
for (const [name, frame, words] of sentBack) {
  test(`is sent back with a red ring: ${name}`, async ({ page }) => {
    await draw(page, frame)
    await send(page)
    await expect(note(page)).toContainText('Sent back')
    await expect(note(page)).toContainText(words)
    await expect(page.locator('.red-ring')).toHaveCount(1)
    await expect(page.locator('.red-ring')).toBeVisible()
    // The player can change the drawing at once, and the old verdict goes away.
    await toDrawing(page)
    await page.getByLabel(/^How many holes/).fill('5')
    await expect(note(page)).toHaveCount(0)
  })
}

test('an empty drawing is sent back', async ({ page }) => {
  await send(page)
  await expect(note(page)).toContainText('Sent back')
})

test('typed values are forgiving, and nonsense is explained and dropped', async ({ page }) => {
  await draw(page, { modifier: 'M' })
  const box = page.getByLabel('Position tolerance in mm')
  await box.fill('0,15 mm')
  await box.blur()
  await expect(box).toHaveValue('0.15')
  await box.fill('abc')
  await expect(page.getByRole('alert')).toContainText('not a number')
  await box.blur()
  await expect(box).toHaveValue('0.15')
  await box.fill('3')
  await expect(page.getByRole('slider', { name: 'Position tolerance' })).toHaveAttribute('max', '3')
})

test('work is still there after a reload, and earlier tries can be put back', async ({ page }) => {
  await draw(page, { modifier: 'M', value: '0.3' })
  await send(page)
  await expect(note(page)).toBeVisible()
  await page.getByRole('button', { name: 'Fix the drawing' }).click()
  await page.getByLabel('Position tolerance in mm').fill('0.12')
  await page.reload()
  await toDrawing(page)
  await expect(page.getByLabel('Position tolerance in mm')).toHaveValue('0.12')
  await page.getByRole('button', { name: 'Tries (1)' }).click()
  await page.getByRole('button', { name: 'Put it back' }).click()
  await expect(page.getByLabel('Position tolerance in mm')).toHaveValue('0.3')
})

test('the handbook opens over the puzzle, and from the reason a drawing is sent back', async ({ page }) => {
  const nav = page.getByRole('navigation')
  if (await page.getByRole('region', { name: 'In this puzzle' }).isHidden()) await nav.getByRole('button', { name: /^Handbook/ }).click()
  await expect(nav.getByRole('button', { name: /^Handbook\s*5/ })).toBeVisible()
  await page.getByRole('region', { name: 'In this puzzle' }).getByRole('button', { name: /^Bonus tolerance/ }).click()
  const book = page.getByRole('dialog', { name: 'Handbook' })
  await expect(book.getByRole('heading', { name: 'Bonus tolerance' })).toBeVisible()
  await book.getByRole('button', { name: 'Back to the bench' }).click()
  await expect(book).toHaveCount(0)
  await expect(nav.getByRole('button', { name: /^Handbook\s*4/ })).toBeVisible()

  await draw(page, { modifier: 'M', count: '' })
  await send(page)
  await page.getByRole('button', { name: 'Read about how many it covers' }).click()
  await expect(book.getByRole('heading', { name: 'How many it covers' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(book).toHaveCount(0)
  // The puzzle is as it was.
  await expect(note(page)).toContainText('covers 1 of 4')
  await toDrawing(page)
  await page.getByRole('button', { name: 'What is position?' }).click()
  await expect(book.getByRole('heading', { name: 'Position' })).toBeVisible()
})

/** The folders whose review has not ended in approval. Only the owner changes that, so no test may assume it. */
const waiting = (folder: string) => readdirSync(join(import.meta.dirname, '..', folder)).filter((id) => {
  const review = join(import.meta.dirname, '..', folder, id, 'review.yaml')
  return existsSync(review) && !/^status: approved/m.test(readFileSync(review, 'utf8'))
})

test('whatever waits for review is listed apart, with what its reviewer needs', async ({ page }) => {
  const [puzzles, pages] = [waiting('puzzles'), waiting('handbook')]
  await page.goto('./#/')
  await expect(page.getByRole('link', { name: /Dowel cover/ })).toContainText(puzzles.includes('p08-dowel-cover') ? 'Draft, not yet reviewed' : 'Not tried yet')
  await expect(page.getByRole('link', { name: /^Drafts and review packets/ })).toHaveCount(puzzles.length + pages.length ? 1 : 0)
  await page.goto('./#/drafts')
  await expect(page.getByRole('link', { name: 'Review packet, with the answer' })).toHaveCount(puzzles.length)
  const links = page.getByRole('link', { name: 'Review this page' })
  await expect(links).toHaveCount(pages.length)
  if (pages.length) {
    await links.first().click()
    // It opens at that page, with the lines that approve it.
    await expect(page.getByText(`handbook/${new URL(page.url()).hash.slice(1)}/review.yaml`)).toBeInViewport()
  }
})

test('a review packet shows how the answer was worked out', async ({ page }) => {
  await page.goto('./review/p08-dowel-cover.html')
  await expect(page.getByRole('heading', { name: 'Why this answer' })).toBeVisible()
  await expect(page.getByText('10.3 − 0.2 = 10.1')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
})

test('the base drawing can be read', async ({ page }) => {
  await toDrawing(page)
  await page.getByRole('tab', { name: /^Base/ }).click()
  await expect(page.getByRole('tabpanel')).toContainText('⌀9.8–10.0')
  await expect(page.getByRole('tabpanel')).toContainText('4X')
})

test.describe('with the bench drawn', () => {
  test.use({ solid: true })

  test('the right drawing is solved and remembered', async ({ page }) => {
    await draw(page, { modifier: 'M' })
    await send(page)
    await expect(note(page)).toContainText('They all fit')
    await expect(note(page)).toContainText('just touches')
    await page.getByRole('link', { name: 'All puzzles' }).last().click()
    await expect(page.getByRole('link', { name: /Dowel cover/ })).toContainText('Solved')
  })

  test('too large a value fails by the right amount, and can be fixed', async ({ page }) => {
    await draw(page, { modifier: 'M', value: '0.3' })
    await send(page)
    await expect(note(page)).toContainText('Fails by 0.1')
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await page.getByLabel('Position tolerance in mm').fill('0.2')
    await send(page)
    await expect(note(page)).toContainText('They all fit')
  })

  test('the live notes follow the part sliders', async ({ page }) => {
    await draw(page, { modifier: 'M' })
    const bench = page.getByRole('button', { name: 'Bench', exact: true })
    if (await bench.isVisible()) await bench.click()
    await expect(page.getByText('⌀0.3 zone')).toBeVisible()
    const size = page.getByRole('slider', { name: /^Hole size/ })
    await size.focus()
    await size.press('Home')
    await expect(page.getByText('⌀0.2 zone')).toBeVisible()
    await size.press('End')
    await expect(page.getByText('⌀0.4 zone')).toBeVisible()
    // The virtual condition does not move, which is the point of it.
    await expect(page.getByText('⌀10.1 always clear')).toBeVisible()
  })

  test('everything the drawing limits can be varied on the part', async ({ page }) => {
    const bench = page.getByRole('button', { name: 'Bench', exact: true })
    const toBench = async () => { if (await bench.isVisible()) await bench.click() }
    await draw(page, { modifier: 'M' })
    await toBench()
    await page.getByRole('button', { name: 'Lean', exact: true }).click()
    await expect(page.getByText('Free to lean inside')).toBeVisible()
    await page.getByRole('slider', { name: /^Hole lean/ }).press('End')
    await expect(page.getByRole('slider', { name: /^Hole lean/ })).toHaveAttribute('aria-valuetext', /0\.3/)
    // A locked frame on the drawing shows what it limits.
    await toDrawing(page)
    await page.getByRole('button', { name: /^See flatness/ }).click()
    await toBench()
    await expect(page.getByText('Flat within 0.05')).toBeVisible()
    await expect(page.getByText('0.5 in or out')).toBeVisible()
    await page.getByRole('slider', { name: /^Outline/ }).press('Home')
    await expect(page.getByRole('slider', { name: /^Outline/ })).toHaveAttribute('aria-valuetext', /0\.5/)
  })

  // Reported by the owner: the note called these holes upright while the picture, rightly, showed them leaning.
  test('a hole is only called square when there is a datum to be square to', async ({ page }) => {
    const bench = page.getByRole('button', { name: 'Bench', exact: true })
    const toBench = async () => { if (await bench.isVisible()) await bench.click() }
    await toDrawing(page)
    await page.getByLabel(/^How many holes/).fill('4')
    await page.getByRole('button', { name: 'Perpendicularity', exact: true }).click()
    await page.getByRole('button', { name: /^Size dimension/ }).click()
    await page.getByRole('button', { name: 'Diameter symbol' }).click()
    await toBench()
    await expect(page.getByText('Nothing to be square to')).toBeVisible()
    await toDrawing(page)
    await page.getByRole('button', { name: 'Add a datum' }).click()
    await page.getByRole('menuitem', { name: 'A', exact: true }).click()
    await toBench()
    await expect(page.getByText('Square, not placed')).toBeVisible()
  })

  test('the pages around the puzzle fit the screen', async ({ page }) => {
    for (const to of ['./#/', './#/drafts', './#/handbook', './#/handbook/mmc']) {
      await page.goto(to)
      await expect(page.getByRole('heading').first()).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), to).toBeLessThanOrEqual(0)
      const small = await page.locator('button:visible, input[type=range]:visible').evaluateAll((list) =>
        list.filter((e) => e.getBoundingClientRect().height < 40).map((e) => e.getAttribute('aria-label') ?? e.textContent))
      expect(small, to).toEqual([])
    }
  })

  test('nothing hangs over the side, and every button is large enough for a finger', async ({ page }) => {
    await draw(page, { modifier: 'M', datums: ['A', 'B', 'C'] })
    const check = async () => {
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
      const small = await page.locator('button:visible, a:visible, input[type=range]:visible').evaluateAll((list) =>
        list.map((e) => ({ name: e.getAttribute('aria-label') ?? e.textContent, box: e.getBoundingClientRect(), idle: getComputedStyle(e).pointerEvents === 'none' })).filter(({ box, idle }) => !idle && (box.width < 40 || box.height < 40)).map(({ name }) => name))
      expect(small).toEqual([])
    }
    await check()
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await draw(page, { modifier: 'M' })
    await send(page)
    await expect(note(page)).toBeVisible()
    await check()
  })
})
