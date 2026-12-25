import { expect, type Page } from '@playwright/test'
import { note, send, test, toBench, toDrawing } from './bench'

/** `on` is the surface it goes on, by what the button over it is called. */
type Frame = { value?: string; datums?: string[]; diameter?: boolean; on?: RegExp }

async function draw(page: Page, tool: string, { value = '0.05', datums = ['A-B'], diameter = false, on = /^Surface of the/ }: Frame = {}) {
  await toDrawing(page)
  await page.getByRole('button', { name: tool, exact: true }).click()
  await page.getByRole('button', { name: on }).click()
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

test.describe('puzzle 15, the drum of a laser printer', () => {
  test.beforeEach(async ({ page }) => { await open(page, 'p15-printer-drum', 'Laser printer drum') })
  const drum = { on: /^Surface of the drum/, value: '0.04' }

  test('total runout with what the developer roller leaves is the answer', async ({ page }) => {
    await page.getByRole('tab', { name: /^Printer/ }).click()
    await expect(page.locator('#sheet-view')).toContainText('Toner')
    await page.getByRole('tab', { name: /^Drum unit/ }).click()
    await draw(page, 'Total runout', drum)
    await toBench(page)
    await expect(page.getByText('Its page is clean')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('Every page is clean')
    await expect(note(page)).toContainText('no good drum unit is wasted')
  })

  test('circular runout stops the bands and leaves a pale side, and changing the control solves it', async ({ page }) => {
    await draw(page, 'Circular runout', drum)
    await toBench(page)
    await expect(page.getByText('Each ring moves 0.04')).toBeVisible()
    await page.getByRole('slider', { name: 'Taper' }).press('End')
    const tag = page.getByRole('button', { name: 'Its page is pale on one side' })
    await expect(tag).toHaveAttribute('aria-expanded', 'false')
    await tag.click()
    await expect(page.getByText('The thinner end prints paler.')).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('One side is pale')
    await expect(note(page)).toContainText('Together that makes 0.09')
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await toDrawing(page)
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await draw(page, 'Total runout', drum)
    await send(page)
    await expect(note(page)).toContainText('Every page is clean')
  })

  test('both of the other controls work together, and scrap good drums', async ({ page }) => {
    await draw(page, 'Circular runout', { ...drum, value: '0.02' })
    await draw(page, 'Cylindricity', { ...drum, value: '0.02', datums: [] })
    await send(page)
    await expect(note(page)).toContainText('it is wasteful')
    await expect(note(page)).toContainText(/On this one the drum moves 0\.0\d+/)
  })

  test('the drawing keeps its place on a low screen, with a frame on it and three controls to pick from', async ({ page }) => {
    await draw(page, 'Circular runout', drum)
    // Letters are a little wider on some machines.
    await page.addStyleTag({ content: '.puzzle * { letter-spacing: 0.2px }' })
    for (const [width, height] of [[960, 600], [1024, 640], [1280, 600], [1366, 625]] as const) {
      await page.setViewportSize({ width, height })
      await page.waitForTimeout(150)
      await expect(page.locator('.page-view svg.drawing'), `${width} × ${height}`).toBeVisible()
      await expect(page.getByRole('button', { name: 'Remove', exact: true })).toBeInViewport({ ratio: 1 })
    }
  })

  test('all of what the page allows leaves nothing for the developer roller', async ({ page }) => {
    await draw(page, 'Total runout', { ...drum, value: '0.05' })
    await send(page)
    await expect(note(page)).toContainText('One side is pale')
    await expect(note(page)).toContainText('The developer roller allows 0.04')
  })

  const sentBack: [string, string, Frame, RegExp, string][] = [
    ['no datum', 'Total runout', { datums: [] }, /axis/, 'common datum axis'],
    ['a diameter symbol', 'Total runout', { diameter: true }, /takes no diameter symbol/, ''],
    ['a perfect cylinder about any axis', 'Cylindricity', { datums: [] }, /not fully controlled/, 'datum reference frame'],
    ['cylindricity with a datum', 'Cylindricity', {}, /datum/, ''],
  ]
  for (const [name, tool, frame, words, topic] of sentBack) {
    test(`is sent back: ${name}`, async ({ page }) => {
      await draw(page, tool, { ...drum, ...frame })
      await send(page)
      await expect(note(page)).toContainText('Sent back')
      await expect(note(page)).toContainText(words)
      if (topic) await expect(note(page).getByText(`Read about ${topic}`)).toBeVisible()
    })
  }

  // One journal can be a good datum. The game does not pretend to know, so it neither passes nor blames the player.
  test('one journal by itself is not judged yet', async ({ page }) => {
    await draw(page, 'Total runout', { ...drum, datums: ['A'] })
    await send(page)
    await expect(note(page)).toContainText('cannot judge this callout yet')
  })
})

const [seat, drum] = [/^Surface of the seal seat/, /^Surface of the drum/]
const openPump = (page: Page) => open(page, 'p16-feed-pump', 'Feed pump shaft')
/** The switch between the two surfaces that are the player's. */
const which = (page: Page, name: RegExp) => page.getByRole('group', { name: 'What to work on' }).getByRole('button', { name })

test.describe('puzzle 16, two surfaces on one shaft', () => {
  test.beforeEach(async ({ page }) => { await openPump(page) })

  test('each surface gets the control that it needs', async ({ page }) => {
    await draw(page, 'Circular runout', { on: seat })
    await expect(which(page, /^Seal seat/)).toHaveText(/has a frame/)
    await expect(which(page, /^Drum/)).toHaveText(/no frame yet/)
    await which(page, /^Drum/).click()
    await draw(page, 'Total runout', { on: drum, value: '0.08' })
    await expect(which(page, /^Drum/)).toHaveText(/has a frame/)
    await send(page)
    await expect(note(page)).toContainText('The boiler gets its water')
    await expect(note(page)).toContainText('no good pump shaft is wasted')
  })

  // A control that was picked goes on whatever surface is pressed next, also when the other one was being worked on.
  test('the same control on both lets the drum taper, and one try is enough to put it right', async ({ page }) => {
    await draw(page, 'Circular runout', { on: seat })
    await which(page, /^Drum/).click()
    await draw(page, 'Circular runout', { on: drum, value: '0.08' })
    await expect(which(page, /^Drum/)).toHaveAttribute('aria-pressed', 'true')
    await send(page)
    await expect(note(page)).toContainText('The drum rubs')
    await expect(note(page)).toContainText('one end is larger than the other')
    await page.getByRole('button', { name: 'Fix the drawing' }).click()
    await toDrawing(page)
    await page.getByRole('button', { name: 'Remove', exact: true }).click()
    await draw(page, 'Total runout', { on: drum, value: '0.08' })
    await send(page)
    await expect(note(page)).toContainText('The boiler gets its water')
  })

  test('total runout under the lip works too, but scraps tapered shafts', async ({ page }) => {
    await draw(page, 'Total runout', { on: seat })
    await which(page, /^Drum/).click()
    await draw(page, 'Total runout', { on: drum, value: '0.08' })
    await send(page)
    await expect(note(page)).toContainText('but it is wasteful')
    await expect(note(page)).toContainText(/over its whole length, and you allow 0\.05/)
  })

  test('a surface that is left out is sent back, and marked on the drawing', async ({ page }) => {
    await draw(page, 'Circular runout', { on: seat })
    await send(page)
    await expect(note(page)).toContainText('Sent back')
    await expect(note(page)).toContainText(/drum/)
  })

  test('the bench and the frame are always about the same surface', async ({ page }) => {
    await draw(page, 'Circular runout', { on: seat })
    await toBench(page)
    await expect(page.getByText('Each ring moves 0.05')).toBeVisible()
    await page.getByRole('group', { name: /as made$/ }).getByRole('button', { name: 'Drum', exact: true }).click()
    await expect(page.getByText('Loose surface')).toBeVisible()
    await expect(which(page, /^Drum/)).toHaveAttribute('aria-pressed', 'true')
    await which(page, /^Seal seat/).click()
    await expect(page.getByText('Each ring moves 0.05')).toBeVisible()
  })
})

test.describe('with the 3D bench', () => {
  test.use({ solid: true })

  test('the drum prints its page, can be looked at from every side, released and cut open', async ({ page }) => {
    const views = page.getByRole('group', { name: /as made$/ })
    await open(page, 'p15-printer-drum', 'Laser printer drum')
    await toBench(page)
    await expect(page.getByText('Its page has bands')).toBeVisible()
    await draw(page, 'Circular runout', { on: /^Surface of the drum/, value: '0.04' })
    await toBench(page)
    await page.getByRole('slider', { name: 'Taper' }).press('End')
    await expect(page.getByRole('slider', { name: 'Taper' })).toHaveAttribute('aria-valuetext', /^0\.05 /)
    await expect(page.getByText('Its page is pale on one side')).toBeVisible()
    await views.getByRole('button', { name: 'Journals A, B', exact: true }).click()
    await expect(page.getByText('Journals within 0.01')).toBeVisible()
    await views.getByRole('button', { name: 'The rest', exact: true }).click()
    await expect(page.getByText('Within 0.4', { exact: true })).toBeVisible()
    await send(page)
    await expect(note(page)).toContainText('One side is pale')
    await toBench(page)
    const film = page.getByLabel('Move through the release')
    for (const key of ['Home', 'End']) await film.press(key)
    await expect(page.getByText(/Cut open along the axis\. The drum moves 0\.05 too much/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })

  test('the pump shaft can be looked at from every side, runs in the pump and is cut open', async ({ page }) => {
    await openPump(page)
    await draw(page, 'Circular runout', { on: seat, value: '0.1' })
    await which(page, /^Drum/).click()
    await draw(page, 'Circular runout', { on: drum, value: '0.08' })
    await toBench(page)
    await page.getByRole('slider', { name: 'Taper' }).press('End')
    await expect(page.getByRole('slider', { name: 'Taper' })).toHaveAttribute('aria-valuetext', /^0\.05 /)
    const views = page.getByRole('group', { name: /as made$/ })
    await views.getByRole('button', { name: 'Journals A, B', exact: true }).click()
    await expect(page.getByText('Journals within 0.01')).toBeVisible()
    await views.getByRole('button', { name: 'The rest', exact: true }).click()
    await expect(page.getByText('Within 0.5', { exact: true })).toBeVisible()
    await page.getByRole('slider', { name: /shoulders/i }).press('Home')
    await expect(page.getByRole('slider', { name: /shoulders/i })).toHaveAttribute('aria-valuetext', '0.25 in')
    await send(page)
    await expect(note(page)).toContainText('It leaks, and it rubs')
    const film = page.getByLabel('Move through the release')
    for (const key of ['Home', 'End']) await film.press(key)
    await expect(page.getByText(/Cut open along the axis\. The seal seat moves 0\.05 too much and the drum moves 0\.05 too much/)).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
  })
})
