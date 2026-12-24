import { describe, expect, it } from 'vitest'
import { layoutFaced } from '../../src/drawing/faced-layout'
import type { Box } from '../../src/drawing/layout'
import { crowded } from '../../src/drawing/leaders'
import { shapeOf } from '../../src/drawing/PartDrawing'
import { crosses, through } from '../../src/drawing/place'
import type { Vec2 } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { HEAD } from '../fixtures/cylinder-head'

const puzzle = loadPuzzle(HEAD)
const flat = { value: 0.05, datums: [] }
const answers: [string, Answer][] = [
  ['nothing', {}], ['a frame on the face', { flatness: flat }], ['a frame on the thickness', { flatness: { ...flat, attach: 'size' } }],
  ['a frame on the thickness with its bonus', { flatness: { value: 0.125, modifier: 'M', datums: [], attach: 'size' } }],
  ['two frames', { flatness: { ...flat, attach: 'size' }, parallelism: { value: 0.125, datums: [{ letter: 'A' }] } }],
]
// What the paper measures on a desktop, a tablet and a phone, upright and on its side, and when it is enlarged.
const sizes = [[512, 480], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [560, 480], [860, 560], [1100, 700]] as const
const all = answers.flatMap(([name, answer]) => sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, answerToPart(puzzle, answer), w, h] as const))
/** One with pieces that stand out past its face. */
const cell = answerToPart(loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p17-battery-module/puzzle.yaml'), 'utf8')), {})
const cells = sizes.map(([w, h]) => [`a battery cell at ${w} × ${h}`, cell, w, h] as const)
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

describe('the sheet of a part whose seating face is the player\'s', () => {
  it('is its own kind of drawing', () => { expect(shapeOf(answerToPart(puzzle, {}))).toBe('faced') })

  it('shows what stands out past the face, and nothing that is hidden behind it', () => {
    expect([layoutFaced(cell, 512, 480).beyond.length, layoutFaced(answerToPart(puzzle, {}), 512, 480).beyond.length]).toEqual([2, 0])
  })

  it.each([...all, ...cells])('keeps everything on it, clear of the rest, with leaders that are easy to tell apart: %s', (_name, part, width, height) => {
    const { boxes, leads, face, edge, width: w, height: h, scale } = layoutFaced(part, width, height)
    expect(width / w).toBeGreaterThan(0.6)
    expect(scale).toBeGreaterThan(0.6)
    const names = Object.keys(boxes)
    expect(names.filter((n) => { const b = boxes[n] as Box; return b.x < 0 || b.y < 0 || b.x + b.width > w || b.y + b.height > h })).toEqual([])
    expect(names.flatMap((a, i) => names.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
    for (const [name, points] of Object.entries(leads)) {
      const hits = names.filter((n) => n !== 'face view' && n !== 'edge view' && points.slice(1).some((p, i) => through(points[i] as Vec2, p, boxes[n] as Box)))
      expect([name, hits]).toEqual([name, []])
      const [x, y] = points.at(-1) as Vec2
      const away = (v: Box) => x < v.x - 1 || x > v.x + v.width + 1 || y < v.y - 1 || y > v.y + v.height + 1
      expect([name, [face, edge].filter((v) => away(v) && crosses(points, v)).length]).toEqual([name, 0])
    }
    expect(crowded(leads)).toEqual([])
    for (const { id } of part.controls) expect(names).toContain(id)
  })

  it('ends the leader of a frame for the face on that face, and nowhere else', () => {
    for (const [w, h] of sizes) {
      const { leads, seat } = layoutFaced(answerToPart(puzzle, { flatness: flat }), w, h)
      const [x, y] = leads.surface?.at(-1) as Vec2
      const [[ax, ay], [bx, by]] = seat
      expect(Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax)) / Math.hypot(bx - ax, by - ay)).toBeLessThan(0.01)
    }
  })

  it('starts each leader at the frame that it is for', () => {
    for (const [w, h] of sizes) for (const [, answer] of answers) {
      const { leads, boxes, onSurface } = layoutFaced(answerToPart(puzzle, answer), w, h)
      for (const [name, [from]] of Object.entries(leads)) {
        const box = boxes[name === 'surface' ? onSurface[0]?.control.id ?? '' : name] as Box
        const [x, y] = from as Vec2
        const off = Math.hypot(Math.max(box.x - x, 0, x - box.x - box.width), Math.max(box.y - y, 0, y - box.y - box.height))
        expect([name, w, h, off < 5]).toEqual([name, w, h, true])
      }
    }
  })

  it('keeps the thickness close to the line that it is measured along', () => {
    for (const [w, h] of sizes) for (const [, answer] of answers) {
      const { leads } = layoutFaced(answerToPart(puzzle, answer), w, h)
      const [, turn, end] = leads.callout as [Vec2, Vec2, Vec2]
      expect(end[1] - turn[1]).toBeLessThan(95)
    }
  })

  it('leaves the rest of the sheet where it is while the player adds frames', () => {
    for (const [w, h] of sizes) {
      const [bare, ...framed] = answers.slice(0, 4).map(([, a]) => layoutFaced(answerToPart(puzzle, a), w, h))
      for (const one of framed) {
        expect([one.face, one.edge]).toEqual([bare?.face, bare?.edge])
        expect(one.locked.map((f) => [f.x, f.y])).toEqual(bare?.locked.map((f) => [f.x, f.y]))
      }
    }
  })

  it('finds a place for everything on a sheet of any size, however small', () => {
    for (const [w, h] of [[346, 335], [370, 281], [360, 266], [375, 266], [320, 266], [495, 154], [540, 121], [201, 121]] as const) {
      for (const [, answer] of answers) expect(layoutFaced(answerToPart(puzzle, answer), w, h).locked).toHaveLength(2)
    }
  })

  it('shows what can be seen in the face: the pockets, and the holes in them and beside them', () => {
    const { openings } = layoutFaced(answerToPart(puzzle, {}), 560, 560)
    expect(openings).toHaveLength(10)
  })
})
