import { expect, type Page } from '@playwright/test'
import { drawFrame, type Frame, note, send, test, toBench } from './bench'

const open = async (page: Page, puzzle: string, title: string) => {
  await page.goto(`./#/${puzzle}`)
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
const face = { diameter: false, on: /^Top face/ }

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

test.describe('puzzle 3, a cover that seals', () => {
  answers('p03-sealing-cover', 'Sealing cover', [
    ['a flat face closes the gap', 'Flatness', { ...face, value: '0.05' }, 'It seals', /exactly the 0\.05 gap/],
    ['a flatter one scraps good covers', 'Flatness', { ...face, value: '0.03' }, 'wasteful', /of every 100/],
    ['beside the thickness, it holds the middle', 'Flatness', { value: '0.05', diameter: false }, 'Gap too wide by 0.2', /bows by 0\.25/],
    ['a datum means nothing here', 'Flatness', { ...face, value: '0.05', datums: ['A'] }, 'Sent back', /datum/i],
  ])

  test('the thickness alone lets it bend', async ({ page }) => {
    await open(page, 'p03-sealing-cover', 'Sealing cover')
    await toBench(page)
    await expect(page.getByText('Never past 8.2 thick', { exact: true })).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('Gap too wide by 0.35')
  })
})

test.describe('puzzle 6, a spacer that is the same height all over', () => {
  answers('p06-even-spacer', 'Even spacer', [
    ['parallel to the face it stands on', 'Parallelism', { ...face, value: '0.04', datums: ['A'] }, 'Even all over', /all that is allowed/],
    ['a flat top can still tilt', 'Flatness', { ...face, value: '0.01' }, 'Uneven by 0.16 too much', /perfectly flat, but/],
    ['parallel to nothing', 'Parallelism', { ...face, value: '0.04' }, 'Sent back', /datum/i],
  ])

  test('every view of the drawing can be tried', async ({ page }) => {
    await open(page, 'p06-even-spacer', 'Even spacer')
    await toBench(page)
    await expect(page.getByText('One side 0.2 higher', { exact: true })).toBeVisible()
    for (const [view, words] of [['Outside', '⌀39.7 to ⌀40.3'], ['Face A', 'Flat within 0.01']] as const) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await expect(page.getByText(words, { exact: true })).toBeVisible()
    }
  })
})

test.describe('drawn in 3D', () => {
  test.use({ solid: true })
  for (const [puzzle, title, tool, frame] of [
    ['p03-sealing-cover', 'Sealing cover', 'Flatness', { ...face, value: '0.03' }],
    ['p06-even-spacer', 'Even spacer', 'Parallelism', { ...face, value: '0.02', datums: ['A'] }],
  ] as const) {
    test(`${puzzle} plays from the first step to the scrap bin`, async ({ page }) => {
      await open(page, puzzle, title)
      await drawFrame(page, tool, { ...frame, ...('datums' in frame && { datums: [...frame.datums] }) } as Frame)
      await send(page)
      await expect(page.locator('canvas')).toBeVisible()
      const rule = page.getByLabel('Move through the release')
      const most = Number(await rule.getAttribute('max'))
      for (const share of [0.1, 0.35, 0.5, 0.75, 0.98]) await rule.fill(String(Number((Math.floor((share * most) / 0.05) * 0.05).toFixed(2))))
      await expect(page.getByText(/so it is scrapped/)).toBeVisible()
      expect(await fits(page)).toBeLessThanOrEqual(0)
    })
  }
})

test('the handbook has a page with a live example for each', async ({ page }) => {
  for (const [id, title] of [['flatness', 'Flatness'], ['parallelism', 'Parallelism']] as const) {
    await page.goto(`./#/handbook/${id}`)
    await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible()
  }
})
