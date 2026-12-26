import { readdirSync, readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { parse } from 'yaml'
import { without3D } from './without-3d'

test.skip(({ viewport }) => viewport?.width !== 1440, 'Mouse, keyboard and start-up checks need only one size')

test.beforeEach(async ({ page }) => {
  await page.goto('./#/p08-dowel-cover')
  await expect(page.getByRole('button', { name: /^Magnifying lens/ })).toBeVisible()
})

test('the puzzle can be solved with the keyboard alone', async ({ page }) => {
  const reach = async (name: RegExp) => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab')
      const label = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '')
      if (name.test(label)) return
    }
    throw new Error(`Tab never reached ${String(name)}`)
  }
  await reach(/^Position$/)
  await page.keyboard.press('Enter')
  await reach(/^Size dimension/)
  await page.keyboard.press('Enter')
  await reach(/^How many holes/)
  await page.keyboard.type('4')
  await reach(/^Diameter symbol/)
  await page.keyboard.press('Space')
  await reach(/^Position tolerance in mm/)
  await page.keyboard.type('0.2')
  await reach(/^Material condition/)
  await page.keyboard.press('Enter')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await reach(/^Add a datum/)
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await reach(/^Send to the shop/)
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status')).toContainText('They all fit')
})

test('one drag of the slider is one undo', async ({ page }) => {
  await page.getByRole('button', { name: 'Position', exact: true }).click()
  await page.getByRole('button', { name: /^Size dimension/ }).click()
  const box = page.getByLabel('Position tolerance in mm')
  const slider = page.getByRole('slider', { name: 'Position tolerance' })
  const at = await slider.boundingBox()
  if (!at) throw new Error('No slider')
  const x = (v: number) => at.x + 24 + (v / 0.6) * (at.width - 48)
  const y = at.y + 30
  await page.mouse.move(x(0.5), y)
  await page.mouse.down()
  await page.mouse.move(x(0.35), y, { steps: 6 })
  await page.mouse.move(x(0.2), y, { steps: 6 })
  await page.mouse.up()
  // The pointer sits exactly where the mouse let go.
  await expect(box).toHaveValue('0.2')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(box).toHaveValue('0.5')
  await page.keyboard.press('Control+Shift+z')
  await expect(box).toHaveValue('0.2')
})

test('the lens steps through the holes and can be held over one', async ({ page }) => {
  const lens = page.getByRole('button', { name: /^Magnifying lens/ })
  await expect(lens).toHaveAccessibleName(/hole 1 of 4/)
  await lens.click()
  await expect(lens).toHaveAccessibleName(/hole 2 of 4/)
  const from = await lens.boundingBox()
  if (!from) throw new Error('No lens')
  await page.mouse.move(from.x + 90, from.y + 90)
  await page.mouse.down()
  // The hole nearest the viewer is the third or fourth one, well inside the bench.
  await page.mouse.move(1040, 400, { steps: 8 })
  await page.mouse.up()
  await expect(lens).not.toHaveAccessibleName(/hole 2 of 4/)
  const to = await lens.boundingBox()
  expect(Math.abs((to?.x ?? 0) - from.x)).toBeGreaterThan(100)

  // A release puts it back and shows the hole that decides the result. The other holes can still be visited.
  await page.getByLabel(/^How many holes/).fill('4')
  await page.getByRole('button', { name: 'Position', exact: true }).click()
  await page.getByRole('button', { name: /^Size dimension/ }).click()
  await page.getByRole('button', { name: 'Diameter symbol' }).click()
  await page.getByRole('button', { name: 'Add a datum' }).click()
  await page.getByRole('menuitem', { name: 'A', exact: true }).click()
  await page.getByRole('button', { name: 'Send to the shop' }).click()
  await expect(lens).toHaveAccessibleName(/overlap 0.3/)
  expect((await lens.boundingBox())?.x).toBeCloseTo(from.x, 0)
  await lens.click()
  await expect(lens).toHaveAccessibleName(/overlap/)
})

test('the view turns with the arrow keys and can be reset', async ({ page }) => {
  const pages = page.getByRole('region', { name: 'In this puzzle' })
  await expect(pages).toBeVisible()
  await page.getByRole('img', { name: /^The cover and what it goes on/ }).focus()
  // The list of handbook pages gets out of the way once the player starts on something else.
  await expect(pages).toHaveCount(0)
  await page.keyboard.press('ArrowLeft')
  await page.getByRole('button', { name: 'Reset view' }).click()
  await expect(page.getByRole('button', { name: 'Reset view' })).toHaveCount(0)
})

test('a release can be played, paused and stepped through', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.getByLabel(/^How many holes/).fill('4')
  await page.getByRole('button', { name: 'Position', exact: true }).click()
  await page.getByRole('button', { name: /^Size dimension/ }).click()
  await page.getByRole('button', { name: 'Diameter symbol' }).click()
  await page.getByRole('button', { name: 'Add a datum' }).click()
  await page.getByRole('menuitem', { name: 'A', exact: true }).click()
  await page.getByRole('button', { name: 'Send to the shop' }).click()
  const bar = page.getByRole('slider', { name: 'Move through the release' })
  const time = async () => Number(await bar.inputValue())
  await expect.poll(time, { timeout: 10_000 }).toBeGreaterThan(0.3)
  // The verdict waits for the picture.
  await expect(page.getByRole('status')).toHaveCount(0)
  await page.getByRole('button', { name: 'Pause' }).click()
  const paused = await time()
  await page.waitForTimeout(300)
  expect(await time()).toBe(paused)
  const box = await bar.boundingBox()
  if (!box) throw new Error('No release bar')
  await page.mouse.click(box.x + box.width - 40, box.y + 50)
  await expect(page.getByText(/^Cut open where it is tightest/)).toBeVisible()
  await expect(page.getByRole('status')).toContainText('Fails by 0.3')
})

test('the examples in the handbook answer to their rules', async ({ page }) => {
  await page.goto('./#/handbook/pattern-count')
  await page.getByRole('slider', { name: 'Count on the callout' }).fill('4')
  await expect(page.getByText('The callout covers 4 of 6 holes.')).toBeVisible()
  await page.goto('./#/handbook/mmc')
  await page.getByRole('slider', { name: 'Hole size, as made' }).press('End')
  await expect(page.getByText('0.3 stated + 0.3 bonus = ⌀0.6 zone. Always clear: ⌀11.9.')).toBeVisible()
  await page.getByRole('button', { name: 'No modifier' }).click()
  await expect(page.getByText('⌀0.3 zone at every size. Always clear: ⌀11.9.')).toBeVisible()
  await page.getByRole('button', { name: 'At LMC' }).click()
  await page.getByRole('slider', { name: 'Hole size, as made' }).press('Home')
  await expect(page.getByText('0.3 stated + 0.3 bonus = ⌀0.6 zone. Always clear: ⌀11.6.')).toBeVisible()
})

test('the examples with an edge or a pin answer to their rules', async ({ page }) => {
  await page.goto('./#/handbook/datum-reference-frame')
  await page.getByRole('slider', { name: 'Datums in the frame' }).fill('2')
  await expect(page.getByText(/^Can slide along B/)).toBeVisible()
  await page.goto('./#/handbook/unequally-disposed')
  await page.getByRole('slider', { name: 'Outside the true profile, after U' }).fill('0')
  await expect(page.getByText(/^0 out, 0\.5 in/)).toBeVisible()
  await page.goto('./#/handbook/envelope-rule')
  await page.getByRole('slider', { name: 'Pin size, as made' }).press('End')
  await expect(page.getByText('At ⌀20 the pin has to be perfectly straight.')).toBeVisible()
  await page.getByRole('slider', { name: 'Pin size, as made' }).press('Home')
  await expect(page.getByText('At ⌀19.8 the pin may bend by up to 0.2.')).toBeVisible()
})

test('the game still works without 3D', async ({ page }) => {
  await without3D(page)
  await page.reload()
  await expect(page.getByText('cannot show the 3D bench')).toBeVisible()
  await page.getByRole('button', { name: 'Send to the shop' }).click()
  await expect(page.getByRole('status')).toContainText('Sent back')
})

test('the first load stays under 1 MB', async ({ page }) => {
  const sizes: number[] = []
  const session = await page.context().newCDPSession(page)
  await session.send('Network.enable')
  await session.send('Network.setCacheDisabled', { cacheDisabled: true })
  session.on('Network.loadingFinished', (e) => sizes.push(e.encodedDataLength))
  await page.reload()
  await page.waitForLoadState('networkidle')
  const total = sizes.reduce((a, b) => a + b, 0)
  test.info().annotations.push({ type: 'bytes', description: String(total) })
  expect(total).toBeLessThan(1_000_000)
})

// Each puzzle and each page is a test of its own, so that more of them do not run into the time limit of one.
for (const id of readdirSync('puzzles').filter((name) => !name.endsWith('.yaml'))) {
  test(`what ${id} asks for can be read on a small desk`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.goto(`./#/${id}`)
    const brief = page.locator('.brief')
    await expect(brief).toBeVisible()
    const [words, rail] = [await brief.boundingBox(), await page.locator('.rail.top').boundingBox()]
    expect(words && rail && words.y >= rail.y && words.y + words.height <= rail.y + rail.height, await brief.textContent() ?? '').toBe(true)
  })
}

for (const id of readdirSync('handbook')) {
  test(`the handbook page ${id} can be read without scrolling`, async ({ page }) => {
    await page.goto(`./#/handbook/${id}`)
    const { title } = parse(readFileSync(`handbook/${id}/page.yaml`, 'utf8')) as { title: string }
    await expect(page.locator('.leaf h2')).toHaveText(title)
    await expect(page.locator('.example-words')).toBeVisible()
    expect(await page.evaluate(() => Math.max(...[...document.querySelectorAll('.leaf')].map((e) => e.scrollHeight - e.clientHeight)))).toBeLessThanOrEqual(1)
  })
}
