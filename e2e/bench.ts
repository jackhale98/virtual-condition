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

export type Frame = {
  value: string
  diameter?: boolean
  modifier?: 'M' | 'L'
  datums?: string[]
  /** Where the frame goes. The size dimension, unless it says otherwise. */
  on?: RegExp
}

export type PositionFrame = Frame & {
  /** How far the zone stands above the face, for a threaded hole. */
  projected?: string
  /** The hole count, for a feature that is a pattern. */
  count?: string
  /** Smallest and largest, for a puzzle where the player sets the size. */
  size?: [string, string]
}

/** Draws a frame the way a player does, one box at a time. */
export async function drawFrame(page: Page, tool: string, { value, diameter = true, modifier, datums = [], on = /^Size dimension/ }: Frame) {
  await toDrawing(page)
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.getByRole('button', { name: on }).click()
  await page.getByLabel(`${tool} tolerance in mm`).fill(value)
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

/** The two size limits, where the player sets them. A puzzle without any frames has them open already. */
export async function typeSize(page: Page, [min, max]: [string, string], opened = false) {
  await toDrawing(page)
  if (!opened) await page.getByRole('button', { name: 'Size', exact: true }).click()
  await page.getByLabel('Smallest size allowed').first().fill(min)
  await page.getByLabel('Largest size allowed').first().fill(max)
}

export async function drawPosition(page: Page, { count, size, projected, datums = ['A'], ...frame }: PositionFrame) {
  await toDrawing(page)
  if (count) await page.getByLabel(/^How many holes/).fill(count)
  if (size) await typeSize(page, size)
  await drawFrame(page, 'Position', { datums, ...frame })
  if (projected) {
    await page.getByRole('button', { name: 'Projected tolerance zone' }).click()
    await page.getByLabel(/^How far the zone stands/).fill(projected)
  }
}
