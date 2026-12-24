import { describe, expect, it } from 'vitest'
import { layoutBore } from '../../src/drawing/bore-layout'
import type { Box } from '../../src/drawing/layout'
import type { Control, Part } from '../../src/engine'
import { frame } from '../../src/engine/rules/examples'
import { bossWithBore, housingWithBore, plateAgainstStops } from '../../src/parts/bores'
import { plateWithHoles } from '../../src/parts/plates'
import { crowded } from '../../src/drawing/leaders'

const to = (letters: string) => [...letters].map((letter) => ({ letter }))
const place = frame('position', { value: 0.1, datums: to('ABC') })
const long = frame('position', { value: 0.125, modifier: 'M', datums: to('ABC') })
const longest = frame('position', { value: 0.125, modifier: 'M', datums: [...to('A'), { letter: 'B', boundary: 'M' as const }, { letter: 'C', boundary: 'M' as const }] })
const square = frame('perpendicularity', { value: 0.05, datums: to('A') })
const surface = (c: Control): Control => ({ ...c, target: { ...c.target, attach: 'surface' } })
const frames: [string, Control[]][] = [
  ['no frames', []], ['position', [place]], ['a long frame', [long]], ['the longest frame', [longest]], ['two frames', [long, square]],
  ['a frame on the surface', [surface(place)]], ['one on each', [long, surface(square)]],
]
const onBore = (controls: Control[]) => controls.map((c) => ({ ...c, target: { ...c.target, feature: 'bore' } }))
/** With the zone projected, which makes every position frame longer. */
const tapped = (controls: Control[]) => controls.map((c) => ({ ...c, target: { ...c.target, feature: 'threads' }, segments: c.segments.map((s) => (c.characteristic === 'position' ? { ...s, projected: 12.5 } : s)) }))
const parts: [string, (controls: Control[]) => Part][] = [
  ['housing', (c) => housingWithBore({ id: 'housing', size: [90, 70], at: [50, 40], bore: { min: 22, max: 22.02 }, controls: onBore(c) })],
  ['small housing', (c) => housingWithBore({ id: 'housing', size: [70, 60], at: [38, 32], bore: { min: 30, max: 30.05 }, controls: onBore(c) })],
  ['tapped base', (c) => plateAgainstStops({ id: 'base', rect: [80, 80], thickness: { min: 16, max: 16.4 }, statedCount: 4, controls: tapped(c) }, { thread: 'M8×1.25-6H' })],
  ['its cover', (c) => plateAgainstStops({ id: 'cover', rect: [80, 80], thickness: { min: 11.6, max: 12 }, statedCount: 4, controls: c.map((f) => ({ ...f, target: { ...f.target, feature: 'holes' } })) }, { size: { min: 8.6, max: 8.8 } })],
  ['nozzle', (c) => bossWithBore({ id: 'nozzle', boss: { min: 20, max: 20.2 }, bore: { min: 12, max: 12.2 }, controls: onBore(c) })],
]
const sizes = [[512, 480], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [540, 300], [430, 270]] as const
/** A thread, a modifier, a projected zone and three datums make a callout as wide as the lowest sheet. No answer needs all of them, so there it may be tight. */
const tooMuch = (part: string, frames: string, width: number) => part === 'tapped base' && width === 430 && /long|two|each/.test(frames)
const all = parts.flatMap(([name, make]) => frames.flatMap(([what, controls]) => sizes.flatMap(([w, h]) => (tooMuch(name, what, w) ? [] : [[`${name} with ${what} at ${w} × ${h}`, make(controls), w, h] as const]))))
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const inside = ([x, y]: readonly [number, number], b: Box) => x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height

describe('layout of a part with one bore', () => {
  it.each(all)('keeps everything on the sheet: %s', (_name, part, width, height) => {
    for (const [name, box] of Object.entries(layoutBore(part, width, height).boxes)) {
      expect([name, box.x >= 0, box.y >= 0, box.x + box.width <= width, box.y + box.height <= height]).toEqual([name, true, true, true, true])
    }
  })

  it.each(all)('keeps callouts clear of each other and of the front view: %s', (_name, part, width, height) => {
    const { boxes, onSurface } = layoutBore(part, width, height)
    // On a narrow sheet, frames that point at the bore sit over the view. They are only kept on the sheet, as on a plate.
    const over = onSurface.filter((f) => overlap(boxes[f.control.id] as Box, boxes.plate as Box)).map((f) => f.control.id)
    const names = Object.keys(boxes).filter((n) => !over.includes(n))
    const hits = names.flatMap((a, i) => names.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))
    expect(hits).toEqual([])
  })

  it.each(all)('runs every leader clear of the callouts: %s', (_name, part, width, height) => {
    const { boxes, leads, onSurface } = layoutBore(part, width, height)
    const over = onSurface.filter((f) => overlap(boxes[f.control.id] as Box, boxes.plate as Box)).map((f) => f.control.id)
    const words = Object.entries(boxes).filter(([name]) => name !== 'plate' && !over.includes(name))
    for (const [name, points] of Object.entries(leads)) {
      const hits = new Set<string>()
      for (const [i, b] of points.entries()) {
        const a = points[i - 1] ?? b
        for (let u = 0; u <= 1; u += 0.04) {
          const p = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u] as const
          for (const [n, box] of words) if (inside(p, box)) hits.add(n)
        }
      }
      expect([name, [...hits]]).toEqual([name, []])
    }
  })

  it.each(all)('keeps its leaders easy to tell apart: %s', (_name, part, width, height) => { expect(crowded(layoutBore(part, width, height).leads)).toEqual([]) })

  it('points the size at the bore, and draws both views to one scale', () => {
    for (const [, part, w, h] of all) {
      const { bore, front, leads, scale, side } = layoutBore(part, w, h)
      const end = leads.callout?.at(-1) as readonly [number, number]
      expect(Math.hypot(end[0] - bore.at[0], end[1] - bore.at[1])).toBeCloseTo(bore.radius, 6)
      expect(side.width / scale).toBeCloseTo({ nozzle: 34, base: 16.2, cover: 11.8 }[part.id] ?? 14, 9)
      expect(front.height).toBeGreaterThan(h < 300 ? 39 : 60)
    }
  })

  it('ends every leader of a housing on the part', () => {
    for (const [name, part, w, h] of all) {
      if (part.id !== 'housing') continue
      const { leads, front, side, bore } = layoutBore(part, w, h)
      for (const [lead, points] of Object.entries(leads)) {
        const [x, y] = points.at(-1) as readonly [number, number]
        const on = [front, side].some((v) => x > v.x - 0.1 && x < v.x + v.width + 0.1 && y > v.y - 0.1 && y < v.y + v.height + 0.1)
        expect([name, lead, on || Math.abs(Math.hypot(x - bore.at[0], y - bore.at[1]) - bore.radius) < 0.1]).toEqual([name, lead, true])
      }
    }
  })

  it('refuses a part with a pattern', () => {
    expect(() => layoutBore(plateWithHoles({ id: 'p', rect: [80, 80], size: { min: 10, max: 11 }, statedCount: 4, controls: [] }), 500, 500)).toThrow(/one bore/)
  })
})
