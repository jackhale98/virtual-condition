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
