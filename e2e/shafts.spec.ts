import { expect, type Page } from '@playwright/test'
import { note, send, test, toBench, toDrawing } from './bench'

type Frame = { value?: string; datums?: string[]; diameter?: boolean }

async function draw(page: Page, tool: string, { value = '0.05', datums = ['A-B'], diameter = false }: Frame = {}) {
  await toDrawing(page)
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.getByRole('button', { name: /^Surface of the shaft/ }).click()
  await page.getByLabel(`${tool} tolerance in mm`).fill(value)
  if (diameter) await page.getByRole('button', { name: 'Diameter symbol' }).click()
  for (const letter of datums) {
    await page.getByRole('button', { name: 'Add a datum' }).click()
    await page.getByRole('menuitem', { name: letter, exact: true }).click()
  }
}

const open = async (page: Page, puzzle: string, title: string) => {
  await page.goto(`./#/${puzzle}`)
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}

test.describe('puzzle 15, a roller wiped along all of it', () => {
  test.beforeEach(async ({ page }) => { await open(page, 'p15-wiped-roller', 'Wiped roller') })

  test('total runout about both journals is the answer', async ({ page }) => {
    await draw(page, 'Total runout')
    await send(page)
    await expect(note(page)).toContainText('It runs true')
  })

  test('circular runout misses the taper, and changing the control solves it', async ({ page }) => {
    await draw(page, 'Circular runout')
    await toBench(page)
    await expect(page.getByText('Each ring moves 0.05')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('Fails by 0.05')
    await expect(note(page)).toContainText('one end is larger than the other')
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await toDrawing(page)
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await draw(page, 'Total runout')
    await toBench(page)
    await expect(page.getByText('Moves 0.05 at most')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('It runs true')
  })

  const sentBack: [string, string, Frame, RegExp, string][] = [
    ['no datum', 'Total runout', { datums: [] }, /axis/, 'common datum axis'],
    ['a diameter symbol', 'Total runout', { diameter: true }, /takes no diameter symbol/, ''],
    ['concentricity', 'Concentricity', {}, /removed in the 2018 edition/, 'concentricity'],
  ]
  for (const [name, tool, frame, words, topic] of sentBack) {
    test(`is sent back: ${name}`, async ({ page }) => {
      await draw(page, tool, frame)
      await send(page)
      await expect(note(page)).toContainText('Sent back')
      await expect(note(page)).toContainText(words)
      if (topic) await expect(note(page).getByText(`Read about ${topic}`)).toBeVisible()
    })
  }

  // One journal can be a good datum. The game does not pretend to know, so it neither passes nor blames the player.
  test('one journal by itself is not judged yet', async ({ page }) => {
    await draw(page, 'Total runout', { datums: ['A'] })
    await send(page)
    await expect(note(page)).toContainText('cannot judge this callout yet')
  })
})

test.describe('puzzle 16, a seal on one ring', () => {
  test.beforeEach(async ({ page }) => { await open(page, 'p16-seal-line', 'Seal line') })

  test('circular runout is enough', async ({ page }) => {
    await draw(page, 'Circular runout')
    await send(page)
    await expect(note(page)).toContainText('no good shaft is wasted')
  })

  test('total runout works too, but scraps tapered shafts', async ({ page }) => {
    await draw(page, 'Total runout')
    await send(page)
    await expect(note(page)).toContainText('Runs true, but wasteful')
    await expect(note(page)).toContainText(/over its whole length, and you allow 0\.05/)
  })
})

test.describe('with the 3D bench', () => {
  test.use({ solid: true })

  test('the shaft can be turned, looked at from every side, released and fixed', async ({ page }) => {
    await open(page, 'p16-seal-line', 'Seal line')
    await toBench(page)
    await expect(page.getByText('Loose surface')).toBeVisible()
    await draw(page, 'Total runout')
    await toBench(page)
    await page.getByRole('slider', { name: 'Taper' }).press('End')
    await expect(page.getByRole('slider', { name: 'Taper' })).toHaveAttribute('aria-valuetext', /^0\.02 /)
    await page.getByRole('button', { name: 'Journals A, B', exact: true }).click()
    await expect(page.getByText('Journals within 0.01')).toBeVisible()
    await page.getByRole('slider', { name: /^Journal wobble/ }).press('End')
    await expect(page.getByRole('slider', { name: /^Journal wobble/ })).toHaveAttribute('aria-valuetext', /0\.01 /)
    await page.getByRole('button', { name: 'Lengths', exact: true }).click()
    await page.getByRole('slider', { name: /^Surface/ }).press('Home')
    await expect(page.getByRole('slider', { name: /^Surface/ })).toHaveAttribute('aria-valuetext', /79\.8/)
    await send(page)
    await expect(note(page)).toContainText('Runs true, but wasteful')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})
