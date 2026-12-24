import { expect, type Page, test as base } from '@playwright/test'
import { without3D } from './without-3d'

/**
 * Fails a test that leaves an error in the console, whatever else it checks. Tests that only follow the
 * rules of the game switch the 3D off, since drawing it without a graphics card takes most of their time.
 */
export const test = base.extend<{ quiet: undefined; solid: boolean }>({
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

export const toDrawing = async (page: Page) => {
  const tab = page.getByRole('button', { name: 'Drawing', exact: true })
  if (await tab.isVisible()) await tab.click()
}

export const toBench = async (page: Page) => {
  const tab = page.getByRole('button', { name: 'Bench', exact: true })
  if (await tab.isVisible()) await tab.click()
}

export const send = (page: Page) => page.getByRole('button', { name: 'Send to the shop' }).click()
export const note = (page: Page) => page.getByRole('status').filter({ has: page.getByRole('heading') })

export type PositionFrame = {
  /** The hole count, for a feature that is a pattern. */
  count?: string
  /** Smallest and largest, for a puzzle where the player sets the size. */
  size?: [string, string]
  value: string
  diameter?: boolean
  modifier?: 'M' | 'L'
  datums?: string[]
  on?: RegExp
}

/** Draws a position frame the way a player does, one box at a time. */
export async function drawPosition(page: Page, { count, size, value, diameter = true, modifier, datums = ['A'], on = /^Size dimension/ }: PositionFrame) {
  await toDrawing(page)
  if (count) await page.getByLabel(/^How many holes/).fill(count)
  if (size) {
    await page.getByRole('button', { name: 'Size', exact: true }).click()
    await page.getByLabel('Smallest size allowed').first().fill(size[0])
    await page.getByLabel('Largest size allowed').first().fill(size[1])
  }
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
