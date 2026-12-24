import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { expect, type Page } from '@playwright/test'
import { drawPosition, note, send, test, toBench, toDrawing } from './bench'

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.webmanifest': 'application/manifest+json',
}

/** The built game on a server of its own, from a folder like the one on GitHub Pages, that can go away or bring out a new version. */
async function serve() {
  let version = 1
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname.replace('/virtual-condition/', '') || 'index.html'
    readFile(join('dist', path)).then((body) => {
      response.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'text/plain', 'cache-control': 'no-store' })
      response.end(path === 'sw.js' ? `${body.toString()}\n// version ${version}` : body)
    }, () => { response.writeHead(404).end() })
  })
  await new Promise<void>((ready) => { server.listen(0, () => { ready() }) })
  return {
    address: `http://localhost:${(server.address() as AddressInfo).port}/virtual-condition/`,
    renew: () => { version++ },
    stop: () => new Promise<void>((done) => { server.close(() => { done() }); server.closeAllConnections() }),
  }
}

const saved = (page: Page) => expect(page.getByText('Saved on this device.')).toBeVisible()

test.use({ serviceWorkers: 'allow' })

test.describe('with the bench drawn', () => {
  test.use({ solid: true })
  test('the whole game works after its server is gone', async ({ page }) => {
    const { address, stop } = await serve()
    await page.goto(address)
    await saved(page)
    await stop()

    // A puzzle that was never opened before, on a page loaded from nothing but this device.
    await page.goto(`${address}#/p08-dowel-cover`)
    await page.reload()
    await toBench(page)
    await expect(page.locator('.bench-side canvas')).toBeVisible()
    await drawPosition(page, { count: '4', value: '0.2', modifier: 'M' })
    await send(page)
    await expect(note(page)).toContainText('They all fit')

    await page.goto(`${address}#/handbook/flatness`)
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Flatness', exact: true })).toBeVisible()
    await expect(page.locator('.example-stage canvas')).toBeVisible()
    // Letters that are missing would be drawn in another font without any error.
    expect(await page.evaluate(() => ['Routed Gothic', 'Cabin', 'Patrick Hand'].filter((font) => !document.fonts.check(`16px "${font}"`)))).toEqual([])
  })
})

const kept = async (page: Page) => {
  await toDrawing(page)
  await expect(page.getByLabel(/^How many holes/)).toHaveValue('4X')
}

test('a new version waits until the player asks for it, and keeps the drawing', async ({ page }) => {
  const { address, renew, stop } = await serve()
  await page.goto(address)
  await saved(page)
  await page.goto(`${address}#/p08-dowel-cover`)
  await drawPosition(page, { count: '4', value: '0.3', modifier: 'M' })
  renew()
  await page.reload()
  await kept(page)
  await expect(page.getByText('A new version is ready')).toHaveCount(0)

  await page.goto(address)
  const loaded = page.waitForEvent('load')
  await page.getByRole('button', { name: /A new version is ready/ }).click()
  await loaded
  await saved(page)
  await expect(page.getByText('A new version is ready')).toHaveCount(0)
  await page.goto(`${address}#/p08-dowel-cover`)
  await kept(page)
  await stop()
})

test('review packets stay pages of their own', async ({ page }) => {
  const { address, stop } = await serve()
  await page.goto(address)
  await saved(page)
  await page.goto(`${address}review/p08-dowel-cover.html`)
  await expect(page.getByRole('heading', { name: 'Dowel cover' }).first()).toBeVisible()
  await expect(page.getByText('Send to the shop')).toHaveCount(0)
  await stop()
})

test('the browser can install it, and is asked to only when the player taps the card', async ({ page }) => {
  const { address, stop } = await serve()
  await page.goto(address)
  const link = await page.locator('link[rel=manifest]').getAttribute('href')
  const manifest = await page.evaluate(async (from) => {
    const read = await (await fetch(from ?? '')).json() as { start_url: string; scope: string; display: string; icons: { src: string; sizes: string }[] }
    const sizes = await Promise.all(read.icons.map(async ({ src }) => { const image = new Image(); image.src = src; await image.decode(); return `${image.naturalWidth}x${image.naturalHeight}` }))
    return { ...read, sizes, start: new URL(read.start_url, new URL(from ?? '', location.href)).href }
  }, link)
  expect(manifest.start).toBe(address)
  expect(manifest.display).toBe('standalone')
  expect(manifest.sizes).toEqual(manifest.icons.map((i) => i.sizes))

  await expect(page.getByRole('button', { name: /Install the game/ })).toHaveCount(0)
  await page.evaluate(() => {
    const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: () => { document.title = 'asked'; return Promise.resolve({ outcome: 'accepted' }) } })
    dispatchEvent(offer)
  })
  await expect(page).not.toHaveTitle('asked')
  await page.getByRole('button', { name: /Install the game/ }).click()
  await expect(page).toHaveTitle('asked')
  await expect(page.getByRole('button', { name: /Install the game/ })).toHaveCount(0)
  await stop()
})
