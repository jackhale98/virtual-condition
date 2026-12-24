import { expect, type Page } from '@playwright/test'
import { drawFrame, type Frame, note, send, test, toBench, typeSize } from './bench'

const open = async (page: Page, puzzle: string, title: string) => {
  await page.goto(`./#/${puzzle}`)
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)

test.describe('puzzle 1, a pin with nothing but a size', () => {
  const tries: [string, [string, string], string, RegExp][] = [
    ['the smallest hole and the play set the two limits', ['9.95', '10'], 'They all fit', /0\.15 is allowed/],
    ['a pin that is too large', ['9.95', '10.04'], 'Too tight by 0.04', /gives it ⌀10/],
    ['a pin that is too small', ['9.9', '10'], 'Too loose by 0.05', /Only 0\.15 is allowed/],
    ['closer limits than the job needs', ['9.97', '9.99'], 'wasteful', /of every 100/],
  ]
  for (const [name, size, head, words] of tries) {
    test(name, async ({ page }) => {
      await open(page, 'p01-snug-pin', 'Snug pin')
      await expect(page.getByText('No frame yet')).toHaveCount(0)
      await typeSize(page, size, true)
      await send(page)
      await expect(note(page)).toContainText(head)
      await expect(note(page)).toContainText(words)
    })
  }

  test('the bushing can be looked at, but not changed', async ({ page }) => {
    await open(page, 'p01-snug-pin', 'Snug pin')
    await page.getByRole('tab', { name: /^Bushing/ }).click()
    await expect(page.getByText('⌀10.0–10.1')).toBeVisible()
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

test.describe('puzzle 2, a rod that may bend', () => {
  answers('p02-sliding-rod', 'Sliding rod', [
    ['an axis at MMC may use all of the guide', 'Straightness', { value: '0.06', modifier: 'M' }, 'They all fit', /exactly the ⌀10\.06/],
    ['LMC lets the largest rod bend the most', 'Straightness', { value: '0.06', modifier: 'L' }, 'Too tight by 0.1', /needs an opening of ⌀10\.16/],
    ['on the surface, Rule 1 still holds', 'Straightness', { value: '0.06', diameter: false, on: /surface/i }, 'wasteful', /of every 100/],
    ['a datum means nothing here', 'Straightness', { value: '0.06', modifier: 'M', datums: ['A'] }, 'Sent back', /datum/i],
  ])

  test('no frame at all works too, but scraps good rods', async ({ page }) => {
    await open(page, 'p02-sliding-rod', 'Sliding rod')
    await toBench(page)
    await expect(page.getByText('Never past ⌀10', { exact: true })).toBeVisible()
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
    await open(page, 'p01-snug-pin', 'Snug pin')
    await typeSize(page, ['9.95', '10'], true)
    await toBench(page)
    await page.getByRole('slider', { name: 'Pin size' }).press('End')
    await expect(page.getByText('Perfectly straight', { exact: true })).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('They all fit')
    expect(await fits(page)).toBeLessThanOrEqual(0)
  })
})
