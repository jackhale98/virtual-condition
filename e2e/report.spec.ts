import { expect } from '@playwright/test'
import { drawPosition, note, send, test } from './bench'

const boxes = async (link: { getAttribute: (name: string) => Promise<string | null> }) => new URL(await link.getAttribute('href') ?? '').searchParams

for (const [puzzle, kind] of [['p08-dowel-cover', 'approved'], ['p11-cordless-drill', 'draft']] as const) {
  test(`a problem in the ${kind} puzzle ${puzzle} can be reported at any time`, async ({ page }) => {
    await page.goto(`./#/${puzzle}`)
    const link = page.getByRole('link', { name: 'Report a problem' })
    await expect(link).toBeVisible()
    await expect(link).toHaveAttribute('target', '_blank')
    const filled = await boxes(link)
    expect(filled.get('puzzle')).toBe(`${puzzle} (${kind})`)
    expect(filled.get('shop')).toBe('Not sent to the shop yet.')
    const area = await link.boundingBox()
    expect(area?.height).toBeGreaterThanOrEqual(44)
  })
}

test('the shop note leads to a report with the drawing and the answer in it', async ({ page }) => {
  await page.goto('./#/p08-dowel-cover')
  await drawPosition(page, { count: '4', value: '0.3', modifier: 'M' })
  await send(page)
  await expect(note(page)).toBeVisible()
  const filled = await boxes(note(page).getByRole('link', { name: /Tell us/ }))
  expect(filled.get('drawing')).toContain('"value":0.3')
  expect(filled.get('drawing')).toContain('"count":4')
  expect(filled.get('shop')).toContain('jams, margin -0.1')
})

test('a puzzle can be suggested from the first page', async ({ page }) => {
  await page.goto('./')
  const link = page.getByRole('link', { name: /^Suggest a puzzle/ })
  await expect(link).toBeVisible()
  expect((await boxes(link)).get('template')).toBe('idea.yml')
})
