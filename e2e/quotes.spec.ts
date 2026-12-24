import { expect, type Page } from '@playwright/test'
import { note, test, toBench, toDrawing } from './bench'

/*
 * Puzzles where the player draws nothing. Three shops each sent a finished drawing. The player makes a part with the
 * sliders, stamps what it shows about a drawing, and orders from the shop that is left.
 */
const open = async (page: Page) => {
  await page.goto('./#/p12-fuel-rail')
  await expect(page.getByRole('heading', { name: 'Fuel rail' })).toBeVisible()
}
const STAMPS = { order: 'Order here', unsafe: 'Lets bad ones through', wasteful: 'Scraps good ones' } as const
type Said = keyof typeof STAMPS
/** How large the bore is, and how far it has drifted at the far end. */
type Rail = readonly [size: string, off: string]

const quote = async (page: Page, shop: string) => { await toDrawing(page); await page.getByRole('tab', { name: shop }).click() }
const make = async (page: Page, [size, off]: Rail) => {
  await page.getByRole('slider', { name: 'Bore size' }).fill(size)
  await page.getByRole('slider', { name: 'Bore drift' }).fill(off)
}
const stamp = (page: Page, said: Said) => page.getByRole('button', { name: STAMPS[said], exact: true })
const say = async (page: Page, shop: string, said: Said, rail?: Rail) => {
  await quote(page, shop)
  if (rail) await make(page, rail)
  await stamp(page, said).click()
  await expect(stamp(page, said)).toHaveAttribute('aria-pressed', 'true')
}
const row = (page: Page, shop: string) => page.getByRole('list', { name: 'Your order' }).getByRole('button', { name: shop })
const place = (page: Page) => page.getByRole('button', { name: 'Place the order' })

const BURSTS: Rail = ['10.3', '0.34']
const HOLDS: Rail = ['10', '0.4']

test('the right shop, with a rail to show what each of the others does', async ({ page }) => {
  await open(page)
  await expect(place(page)).toBeDisabled()
  await say(page, 'Harbor', 'unsafe', BURSTS)
  await say(page, 'North', 'wasteful', HOLDS)
  await expect(place(page)).toBeDisabled()
  await say(page, 'Hill', 'order')
  await place(page).click()
  await expect(note(page)).toContainText('The rail holds')
  await expect(note(page)).toContainText('You also showed what North and Harbor would do')
  await expect(page.getByRole('link', { name: 'All puzzles' }).first()).toBeVisible()

  // All of it is still there the next time.
  await page.reload()
  await expect(row(page, 'Harbor')).toContainText('⌀10.3, 0.34 off')
  await page.getByRole('button', { name: 'Tries (1)' }).click()
  await expect(page.getByRole('region', { name: 'Earlier tries' })).toContainText('Solved')
  await page.goto('./#/drafts')
  await expect(page.getByRole('link', { name: /Fuel rail/ })).toContainText('Solved')
})

for (const { shop, title, words, others } of [
  { shop: 'Harbor', title: 'The rail bursts', words: /You ordered from Harbor\..*Its wall is 8\.45, and it needs 8\.5/, others: ['North', 'Hill'] },
  { shop: 'North', title: 'They hold, but it is wasteful', words: /You ordered from North\..*of every 100 good ones/, others: ['Harbor', 'Hill'] },
] as const) test(`ordering from ${shop} shows what comes of it`, async ({ page }) => {
  await open(page)
  await say(page, others[0], 'unsafe', BURSTS)
  await say(page, others[1], 'wasteful', HOLDS)
  await say(page, shop, 'order')
  await place(page).click()
  await expect(note(page)).toContainText(title)
  await expect(note(page)).toContainText(words)
  // The order can be changed, and one stamp cannot be on two drawings.
  await page.getByRole('button', { name: 'Change the order' }).click()
  await say(page, 'Hill', 'order')
  await expect(row(page, shop)).toContainText('No stamp yet')
  await expect(place(page)).toBeDisabled()
})

test('the right shop is not enough without a rail that shows why', async ({ page }) => {
  await open(page)
  await say(page, 'Harbor', 'unsafe', ['10.3', '0.4'])
  await say(page, 'North', 'wasteful', ['10', '0.2'])
  await say(page, 'Hill', 'order')
  await place(page).click()
  await expect(note(page)).toContainText('Right shop, wrong reason')
  await expect(note(page)).toContainText('Harbor turns your rail down, so it never reaches the engine')
  await expect(note(page)).toContainText('North accepts your rail, so it is not scrapped')

  // A proof goes back on the bench with its drawing, and another rail can take its place.
  await page.getByRole('button', { name: 'Change the order' }).click()
  await row(page, 'North').click()
  await expect(page.getByRole('tab', { name: 'North' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByRole('slider', { name: 'Bore drift' })).toHaveValue('0.2')
  await say(page, 'North', 'wasteful', HOLDS)
  await say(page, 'Harbor', 'unsafe', BURSTS)
  await place(page).click()
  await expect(note(page)).toContainText('You also showed')
})

test('the drawing can be read, but not changed', async ({ page }) => {
  await open(page)
  await quote(page, 'Hill')
  await page.getByRole('button', { name: 'Hint', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Hints' })).toContainText('Do not compare the three numbers')
  await page.getByRole('button', { name: 'Hint', exact: true }).click()
  for (const gone of ['Undo', 'Redo', 'Add a datum', 'Send to the shop']) await expect(page.getByRole('button', { name: gone })).toHaveCount(0)
  // A locked frame shows on the bench what it allows.
  await page.getByRole('button', { name: 'See perpendicularity 0.1 to A on the part' }).click()
  await expect(page.getByRole('slider', { name: /^End B/ })).toBeVisible()
  await expect(page.getByText('This is the same in all three quotes')).toBeAttached()
  await quote(page, 'Engine')
  await expect(page.locator('#sheet-view')).toContainText('Wherever the wall around the bore')
})

test.describe('with the 3D bench', () => {
  test.use({ solid: true })

  test('the same rail is held against each of the drawings', async ({ page }) => {
    await open(page)
    await make(page, ['10.3', '0.28'])
    for (const [shop, zone, verdict] of [['North', '⌀0.5 zone', 'Fails inspection'], ['Harbor', '⌀0.7 zone', 'Passes inspection'], ['Hill', '⌀0.6 zone', 'Passes inspection']] as const) {
      await quote(page, shop)
      await toBench(page)
      await expect(page.getByText(zone, { exact: true })).toBeVisible()
      await expect(page.getByText(verdict, { exact: true })).toBeVisible()
      await expect(page.locator('.lens-caption')).toHaveText('Far end: 0.28 off, wall 8.52')
    }
    for (const [view, slider] of [['Outside A', 'Outside A'], ['End B', 'End B'], ['Feet C', 'Feet C'], ['Outlets', 'Outlets']] as const) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await expect(page.getByRole('slider', { name: slider })).toBeVisible()
    }
    await say(page, 'Harbor', 'unsafe', BURSTS)
    await say(page, 'North', 'wasteful', HOLDS)
    await say(page, 'Hill', 'order')
    await place(page).click()
    await expect(note(page)).toContainText('The rail holds')
    await expect(page.locator('.lens-caption')).toContainText('needs 8.5')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})
