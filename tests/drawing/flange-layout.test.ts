import { describe, expect, it } from 'vitest'
import { entries } from '../../src/app/puzzles'
import { layoutFlange } from '../../src/drawing/flange-layout'
import type { Box } from '../../src/drawing/layout'
import { crowded } from '../../src/drawing/leaders'
import { through } from '../../src/drawing/place'
import type { Vec2 } from '../../src/engine'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'

const puzzle = entries.map((e) => e.puzzle).find((p) => p.id === 'p10-vessel-head')
const head = puzzle?.problem.parts.find((p) => p.id === 'head')
if (!puzzle || !head) throw new Error('No vessel')
const position = (projected?: number): Answer => ({ count: 12, position: { value: 2, datums: ['A', 'B', 'C'].map((letter) => ({ letter })), ...(projected !== undefined && { projected }) } })
const parts = { 'the vessel with nothing on its threads': answerToPart(puzzle, {}), 'the vessel with a frame': answerToPart(puzzle, position()), 'the vessel with a projected zone': answerToPart(puzzle, position(240)), 'the head': head }
const sizes = [[512, 480], [512, 385], [560, 560], [420, 340], [340, 420], [700, 340], [460, 344], [330, 400], [540, 268], [860, 560], [1100, 700]] as const
const overlap = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const near = ({ x, y, width, height }: Box, [px, py]: Vec2) => Math.hypot(Math.max(x - px, 0, px - x - width), Math.max(y - py, 0, py - y - height))

describe('the sheet of a round flange', () => {
  it.each(Object.entries(parts).flatMap(([name, part]) => sizes.map(([w, h]) => [`${name} at ${w} × ${h}`, part, w, h] as const)))('keeps everything on it, clear of the rest: %s', (_name, part, width, height) => {
    const { boxes, leads, width: w, height: h, front, side, center, outside, sizes: callouts, cut, datums } = layoutFlange(part, width, height)
    expect(width / w).toBeGreaterThan(0.5)
    const names = Object.keys(boxes)
    for (const name of names) {
      const b = boxes[name] as Box
      expect([name, b.x >= 0, b.y >= 0, b.x + b.width <= w + 0.5, b.y + b.height <= h + 0.5]).toEqual([name, true, true, true, true])
    }
    const apart = names.filter((n) => n !== 'front' && n !== 'side')
    expect(apart.flatMap((a, i) => apart.slice(i + 1).filter((b) => overlap(boxes[a] as Box, boxes[b] as Box)).map((b) => `${a} on ${b}`))).toEqual([])
    // The box around the round view has corners where a callout may stand, but not on the part itself.
    for (const name of apart) expect(near(boxes[name] as Box, center), name).toBeGreaterThan(outside)
    for (const [name, points] of Object.entries(leads)) {
      const hits = apart.filter((n) => points.slice(1).some((p, i) => through(points[i] as Vec2, p, boxes[n] as Box)))
      expect([name, hits]).toEqual([name, []])
    }
    expect(front.x + front.width).toBeLessThan(side.x)
    expect(crowded(leads)).toEqual([])
    expect(callouts).toHaveLength(4)
    expect(datums.map((d) => d.letter).sort()).toEqual(part.datumFeatures.map((d) => d.letter).sort())
    // What is cut open is one outline without crossings, so its area is that of the wall and the flange.
    for (const outline of cut) expect(Math.abs(outline.reduce((sum, [ax, ay], i) => { const [bx, by] = outline[(i + 1) % outline.length] as Vec2; return sum + ax * by - bx * ay }, 0) / 2)).toBeGreaterThan(20)
  })

  it('leaves everything where it is once there is a frame, and draws a line as far as the zone stands out', () => {
    for (const [w, h] of sizes) {
      const [bare, framed, projected] = [answerToPart(puzzle, { count: 12 }), answerToPart(puzzle, position()), answerToPart(puzzle, position(240))].map((p) => layoutFlange(p, w, h))
      for (const other of [framed, projected]) expect([other?.center, other?.leads, other?.sizes.map((s) => [s.x, s.y])]).toEqual([bare?.center, bare?.leads, bare?.sizes.map((s) => [s.x, s.y])])
      expect([bare?.chains.length, framed?.chains.length, projected?.chains.length]).toEqual([0, 0, 2])
    }
  })
})
