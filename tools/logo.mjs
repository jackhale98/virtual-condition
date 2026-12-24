// Draws the logo and every icon made from it. Run with: node tools/logo.mjs
//
// A hole sits off its true place in a brass plate that is cut open. However far off a legal hole is, it clears
// one circle, its virtual condition. The space left beside that circle is the C, and the circle holds the V.
import { mkdirSync, writeFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const [INK, PAPER, BLUE, BRASS, SHADE] = ['#2b1e16', '#f3ead6', '#1f3fa8', '#e9bd66', '#c9963f']
const MIDDLE = 256

/** A circle drawn by hand. It wanders by a few thousandths of its size, and always in the same way. */
function round(x, radius, seed) {
  const points = Array.from({ length: 72 }, (_, i) => {
    const a = (Math.PI * i) / 36
    const r = radius * (1 + 0.006 * (0.6 * Math.sin(3 * a + seed) + 0.4 * Math.sin(5 * a + 2 * seed)))
    return `${(x + r * Math.cos(a)).toFixed(1)} ${(MIDDLE + r * Math.sin(a)).toFixed(1)}`
  })
  return `M${points.join('L')}Z`
}

/** `corner` rounds the plate, `hole` is the radius of the hole, and `cut` adds the lines of the cut face. */
function logo({ corner, hole, cut, outline = 0 }) {
  const ring = hole * 0.09
  const disc = hole * 0.76
  // The outside of the ring touches the hole on the right.
  const x = MIDDLE + hole - disc - ring / 2
  const lines = Array.from({ length: 24 }, (_, i) => `M${46 * i - 520} 520L${46 * i + 8} -8`).join('')
  const inset = outline / 2
  const plate = `x="${inset}" y="${inset}" width="${512 - outline}" height="${512 - outline}" rx="${corner}"`
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">',
    ...(cut ? [`<clipPath id="plate"><rect ${plate}/></clipPath>`] : []),
    `<rect ${plate} fill="${BRASS}"/>`,
    ...(cut ? [`<path clip-path="url(#plate)" d="${lines}" stroke="${SHADE}" stroke-width="8" fill="none"/>`] : []),
    ...(outline ? [`<rect ${plate} fill="none" stroke="${INK}" stroke-width="${outline}"/>`] : []),
    `<path d="${round(MIDDLE, hole, 1)}" fill="${INK}"/>`,
    `<path d="${round(x, disc, 2)}" fill="${PAPER}" stroke="${BLUE}" stroke-width="${ring.toFixed(1)}"/>`,
    `<path d="M${(x - disc * 0.42).toFixed(1)} ${(MIDDLE - disc * 0.42).toFixed(1)}L${x.toFixed(1)} ${(MIDDLE + disc * 0.5).toFixed(1)}L${(x + disc * 0.42).toFixed(1)} ${(MIDDLE - disc * 0.42).toFixed(1)}" fill="none" stroke="${BLUE}" stroke-width="${(hole * 0.165).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`,
    '</svg>\n',
  ].join('')
}

// Android cuts a maskable icon to any shape it likes, and only promises a circle of 40% around the middle.
const full = logo({ corner: 0, hole: 190, cut: true })
const tile = logo({ corner: 104, hole: 204, cut: true })
const small = logo({ corner: 96, hole: 222, cut: false })

mkdirSync('public/icons', { recursive: true })
writeFileSync('public/favicon.svg', small)
writeFileSync('public/icons/logo.svg', logo({ corner: 84, hole: 196, cut: true, outline: 14 }))

const browser = await chromium.launch()
for (const [name, size, svg] of [['icon-192', 192, tile], ['icon-512', 512, tile], ['maskable-512', 512, full], ['apple-touch-180', 180, full], ['favicon-48', 48, small]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body { margin: 0 } svg { display: block; width: ${size}px }</style>${svg}`)
  await page.screenshot({ path: `public/icons/${name}.png`, omitBackground: true })
  await page.close()
}
await browser.close()
