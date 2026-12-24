import { expect, type Page } from '@playwright/test'
import { note, send, test, toBench, toDrawing } from './bench'

/** `on` is the surface it goes on, by what the button over it is called. */
type Frame = { value?: string; datums?: string[]; diameter?: boolean; on?: RegExp }

async function draw(page: Page, tool: string, { value = '0.05', datums = ['A-B'], diameter = false, on = /^Surface of the shaft/ }: Frame = {}) {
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

  test('the roller can be turned, looked at from every side, released and fixed', async ({ page }) => {
    await open(page, 'p15-wiped-roller', 'Wiped roller')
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
    await expect(note(page)).toContainText('It runs true')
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
