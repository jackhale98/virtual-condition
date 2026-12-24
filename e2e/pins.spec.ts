import { expect, type Page } from '@playwright/test'
import { drawFrame, type Frame, note, send, test, toBench, typeSize } from './bench'

const open = async (page: Page, puzzle: string, title: string) => {
  await page.goto(`./#/${puzzle}`)
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}
/** Moves through the whole release, which draws every step of it. */
const scrub = async (page: Page) => {
  const rule = page.getByLabel('Move through the release')
  const most = Number(await rule.getAttribute('max'))
  for (const share of [0.1, 0.35, 0.6, 0.98]) await rule.fill(String(Number((Math.floor((share * most) / 0.05) * 0.05).toFixed(2))))
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)

test.describe('puzzle 1, the pin of an excavator bucket', () => {
  const tries: [string, [string, string], string, RegExp][] = [
    ['the smallest hole and the play set the two limits', ['39.95', '40.1'], 'The bucket digs without a rattle', /0\.25 is allowed/],
    ['a pin that is too large', ['39.95', '40.15'], 'The pin will not go in', /gives it ⌀40\.1/],
    ['a pin that is too small', ['39.9', '40.1'], 'The bucket rattles', /Only 0\.25 is allowed/],
    ['closer limits than the job needs', ['40', '40.05'], 'wasteful', /of every 100/],
  ]
  for (const [name, size, head, words] of tries) {
    test(name, async ({ page }) => {
      await open(page, 'p01-bucket-pin', 'Bucket pin')
      await typeSize(page, size)
      await send(page)
      await expect(note(page)).toContainText(head)
      await expect(note(page)).toContainText(words)
    })
  }

  test('a frame it does not need makes it tighter to fit', async ({ page }) => {
    await open(page, 'p01-bucket-pin', 'Bucket pin')
    await typeSize(page, ['39.95', '40.1'])
    await drawFrame(page, 'Straightness', { value: '0.05' })
    await send(page)
    await expect(note(page)).toContainText('The pin will not go in')
  })

  test('the bushing and the bucket can be looked at, but not changed', async ({ page }) => {
    await open(page, 'p01-bucket-pin', 'Bucket pin')
    await page.getByRole('tab', { name: /^Bushing/ }).click()
    await expect(page.getByText('⌀40.1–40.2')).toBeVisible()
    await page.getByRole('tab', { name: /^Bucket/ }).click()
    await expect(page.getByText(/Never more than 0\.25 of play/)).toBeVisible()
    expect(await fits(page)).toBeLessThanOrEqual(0)
  })
})

type Try = [name: string, tool: string, frame: Frame, title: string, words: RegExp]
function answers(puzzle: string, title: string, list: Try[]) {
  for (const [name, tool, frame, head, words] of list) {
    test(name, async ({ page }) => {
      await open(page, puzzle, title)
      await drawFrame(page, tool, frame)
      await send(page)
      await expect(note(page)).toContainText(head)
      await expect(note(page)).toContainText(words)
    })
  }
}

test.describe('puzzle 2, a control rod that may bend', () => {
  answers('p02-control-rod', 'Control rod', [
    ['an axis at MMC may use all of the tube', 'Straightness', { value: '0.2', modifier: 'M' }, 'The reactor shuts down', /exactly the ⌀14\.2/],
    ['LMC lets the largest rod bend the most', 'Straightness', { value: '0.2', modifier: 'L' }, 'The reactor keeps running', /needs an opening of ⌀14\.3/],
    ['on the surface, Rule 1 still holds', 'Straightness', { value: '0.2', diameter: false, on: /surface/i }, 'wasteful', /of every 100/],
    ['a datum means nothing here', 'Straightness', { value: '0.2', modifier: 'M', datums: ['A'] }, 'Sent back', /datum/i],
  ])

  test('no frame at all works too, but scraps good rods', async ({ page }) => {
    await open(page, 'p02-control-rod', 'Control rod')
    await toBench(page)
    await expect(page.getByText('Never past ⌀14', { exact: true })).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('wasteful')
  })
})

test.describe('puzzle 5, a boss that stands upright', () => {
  answers('p05-upright-boss', 'Upright boss', [
    ['perpendicular at MMC may use all of the cap', 'Perpendicularity', { value: '0.1', modifier: 'M', datums: ['A'] }, 'They all fit', /exactly the ⌀12\.1/],
    ['too much lean stops the cap', 'Perpendicularity', { value: '0.2', modifier: 'M', datums: ['A'] }, 'Too tight by 0.1', /the cap gives it ⌀12\.1/],
    ['no diameter symbol holds it one way only', 'Perpendicularity', { value: '0.1', diameter: false, datums: ['A'] }, 'Sent back', /./],
    ['position has nothing to start from', 'Position', { value: '0.1', modifier: 'M', datums: ['A'] }, 'Sent back', /./],
  ])
})

test.describe('with the 3D bench', () => {
  test.use({ solid: true })

  test('a boss can be looked at from every side, released and fixed', async ({ page }) => {
    await open(page, 'p05-upright-boss', 'Upright boss')
    await toBench(page)
    await expect(page.getByText('Loose boss')).toBeVisible()
    await drawFrame(page, 'Perpendicularity', { value: '0.1', modifier: 'M', datums: ['A'] })
    await toBench(page)
    await expect(page.getByText('Never past ⌀12.1')).toBeVisible()
    for (const [view, slider] of [['Face A', 'Thickness'], ['Height', 'Boss height'], ['Plate', 'Plate size'], ['Lean', 'Boss lean']] as const) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await expect(page.getByRole('slider', { name: slider })).toBeVisible()
    }
    await send(page)
    await expect(note(page)).toContainText('They all fit')
    expect(await fits(page)).toBeLessThanOrEqual(0)
  })

  test('a pin follows its size limits while they are typed', async ({ page }) => {
    await open(page, 'p01-bucket-pin', 'Bucket pin')
    await typeSize(page, ['39.95', '40.1'])
    await toBench(page)
    await page.getByRole('slider', { name: 'Pin size' }).press('End')
    await expect(page.getByText('Perfectly straight', { exact: true })).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('The bucket digs without a rattle')
    expect(await fits(page)).toBeLessThanOrEqual(0)
  })

  test('a rod that does not go in leaves the reactor running', async ({ page }) => {
    await open(page, 'p02-control-rod', 'Control rod')
    await drawFrame(page, 'Straightness', { value: '0.3', modifier: 'M' })
    await send(page)
    await expect(note(page)).toContainText('The reactor keeps running')
    await scrub(page)
    expect(await fits(page)).toBeLessThanOrEqual(0)
  })
})
