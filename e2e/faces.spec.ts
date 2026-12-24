import { expect, type Page } from '@playwright/test'
import { drawFrame, type Frame, note, send, test, toBench, typeSize } from './bench'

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

test.describe('puzzle 6, the brake disc of a race car', () => {
  const tries: [string, [string, string], string, Frame, string, RegExp][] = [
    ['parallel to the hub, and as thick as the caliper takes', ['9.9', '10.1'], 'Parallelism', { ...face, value: '0.02', datums: ['A'] }, 'The pedal stays steady', /all that is allowed/],
    ['a flat top can still tilt', ['9.9', '10.1'], 'Flatness', { ...face, value: '0.01' }, 'The pedal kicks back', /perfectly flat, but/],
    ['even, but too thick', ['9.9', '10.2'], 'Parallelism', { ...face, value: '0.02', datums: ['A'] }, 'The caliper will not go on', /0\.1 too thick/],
    ['even, but too thin', ['9.8', '10.1'], 'Parallelism', { ...face, value: '0.02', datums: ['A'] }, 'The pedal goes to the floor', /0\.1 too thin/],
    ['parallel to nothing', ['9.9', '10.1'], 'Parallelism', { ...face, value: '0.02' }, 'Sent back', /datum/i],
  ]
  for (const [name, size, tool, frame, head, words] of tries) {
    test(name, async ({ page }) => {
      await open(page, 'p06-brake-disc', 'Brake disc')
      await typeSize(page, size, 'Thickness')
      await drawFrame(page, tool, frame)
      await send(page)
      await expect(note(page)).toContainText(head)
      await expect(note(page)).toContainText(words)
    })
  }

  test('the brake says what it needs', async ({ page }) => {
    await open(page, 'p06-brake-disc', 'Brake disc')
    await page.getByRole('tab', { name: /^Brake/ }).click()
    await expect(page.getByText(/9\.9 to 10\.1 thick/)).toBeVisible()
    expect(await fits(page)).toBeLessThanOrEqual(0)
  })

  test('every view of the drawing can be tried', async ({ page }) => {
    await open(page, 'p06-brake-disc', 'Brake disc')
    await toBench(page)
    await expect(page.getByText('One side 0.4 higher', { exact: true })).toBeVisible()
    for (const [view, words] of [['Outside', '⌀179.7 to ⌀180.3'], ['Face A', 'Flat within 0.01']] as const) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await expect(page.getByText(words, { exact: true })).toBeVisible()
    }
  })
})

test.describe('drawn in 3D', () => {
  test.use({ solid: true })
  for (const [puzzle, title, tool, frame] of [
    ['p03-sealing-cover', 'Sealing cover', 'Flatness', { ...face, value: '0.03' }],
    ['p06-brake-disc', 'Brake disc', 'Parallelism', { ...face, value: '0.01', datums: ['A'] }],
  ] as const) {
    test(`${puzzle} plays from the first step to the scrap bin`, async ({ page }) => {
      await open(page, puzzle, title)
      if (puzzle === 'p06-brake-disc') await typeSize(page, ['9.9', '10.1'], 'Thickness')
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
