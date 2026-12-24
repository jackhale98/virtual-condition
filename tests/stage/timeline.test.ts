import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createJudge, releaseSteps, requireFeature } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import { clearance } from '../../src/stage/exaggerate'
import { HEIGHTS, makeTimeline } from '../../src/stage/timeline'

const open = (id: string) => loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles', id.endsWith('.yaml') ? id : `${id}/puzzle.yaml`), 'utf8'))
const puzzle = open('p08-dowel-cover')
const pins = requireFeature(puzzle.problem.reference, 'holes', 'cylinders')

type Position = { value: number; modifier?: 'M' | 'L' }
function play(position: Position, from = puzzle, size?: { min: number; max: number }) {
  const drawing = answerToPart(from, { count: 4, ...(size && { size }), position: { datums: [{ letter: 'A' }], ...position } })
  const verdict = createJudge(from.problem)(drawing)
  const { worst } = verdict
  if (worst?.type !== 'assembles' && worst?.type !== 'bolts-through' && worst?.type !== 'max-clearance') throw new Error('Expected a worst pair')
  const line = makeTimeline({ steps: releaseSteps(drawing, 'holes', verdict), worst, centers: pins.centers, factor: 20, reference: worst.type === 'bolts-through' ? 8 : 10 })
  const poses = Array.from({ length: 1001 }, (_, i) => line.poseAt((i / 1000) * line.duration))
  return { line, poses, verdict }
}

const cases = [['solved', { value: 0.2, modifier: 'M' }], ['jams', { value: 0.3, modifier: 'M' }], ['jams without MMC', { value: 0.3 }], ['wasteful', { value: 0.2 }], ['room to spare', { value: 0.05, modifier: 'M' }]] as const

describe.each(cases)('release animation: %s', (_name, position) => {
  const { line, poses, verdict } = play(position)
  const overBase = poses.filter((p) => Math.abs(p.base.aside) < 0.7 && Math.abs(p.cover.aside) < 0.7)

  it('never pushes a hole through a dowel it does not clear', () => {
    for (const { base, cover } of overBase) {
      if (cover.lift >= HEIGHTS.pinTop - 1e-9) continue
      expect(Math.min(...cover.holes.map((h, i) => clearance(base.pins[i] ?? h, h)))).toBeGreaterThanOrEqual(-1e-6)
      expect([base.aside, cover.aside]).toEqual([0, 0])
    }
  })

  it('goes all the way down only when it fits', () => {
    const lowest = Math.min(...overBase.map((p) => p.cover.lift))
    expect(lowest).toBeCloseTo(verdict.outcome === 'jams' ? HEIGHTS.pinTop : HEIGHTS.base, 9)
  })

  it('raises gauge pins only through a cover that is seated, without touching the sides', () => {
    for (const { gauge, cover } of poses) {
      if (gauge.rise === 0) continue
      expect(gauge.aside).toBe(0)
      expect(cover.lift).toBeCloseTo(HEIGHTS.base, 9)
      cover.holes.forEach((h, i) => {
        const at = pins.centers[i] ?? [0, 0]
        expect(clearance({ top: at, bottom: at, radius: gauge.radius }, h)).toBeGreaterThanOrEqual(-1e-6)
      })
    }
  })

  it('counts movements down and never back up', () => {
    const left = poses.map((p) => p.left)
    expect(left[0]).toBe(6)
    expect(left.at(-1)).toBe(verdict.outcome === 'jams' && position.value === 0.3 && !('modifier' in position) ? 3 : 0)
    left.forEach((n, i) => { expect(n).toBeLessThanOrEqual(left[i - 1] ?? 6) })
  })

  it('has one named stop for each step, in order, and ends on the last', () => {
    const stops = line.stops.map((s) => s.at)
    expect(stops).toEqual([...stops].sort((a, b) => a - b))
    expect(line.stops.every((s) => s.label.length > 0)).toBe(true)
    expect(stops.at(-1)).toBe(line.duration)
  })

  it('moves smoothly: no jump while anything is in view', () => {
    poses.slice(1).forEach((p, i) => { expect(Math.abs(p.cover.lift - (poses[i]?.cover.lift ?? 0))).toBeLessThan(3) })
  })

  it('changes one cover for another only while it is out of sight', () => {
    const covers = new Set(poses.map((p) => p.cover.holes[0]?.radius))
    expect(covers.size).toBe(verdict.outcome === 'wasteful' ? 2 : 1)
    poses.forEach((pose, i) => {
      const before = poses[i - 1]
      if (!before || before.cover.holes[0]?.radius === pose.cover.holes[0]?.radius) return
      expect(before.cover.aside).toBeGreaterThan(0.98)
      expect(pose.cover.aside).toBeLessThan(-0.98)
    })
  })
})

const bolted = open('p09-bolted-plates')
describe.each([['solved', { value: 0.5, modifier: 'M' }], ['jams', { value: 0.6, modifier: 'M' }], ['wasteful', { value: 0.25, modifier: 'M' }]] as const)('bolts through two plates: %s', (_name, position) => {
  const { line, poses, verdict } = play(position, bolted)

  it('keeps every bolt inside its hole in the lower plate, all the way through', () => {
    for (const { base } of poses) base.pins.forEach((p, i) => { expect(clearance(p, base.holes?.[i] ?? p)).toBeGreaterThanOrEqual(-1e-6) })
  })

  it('lowers the upper plate only as far as the bolts let it', () => {
    const over = poses.filter((p) => Math.abs(p.base.aside) < 0.7 && Math.abs(p.cover.aside) < 0.7)
    expect(Math.min(...over.map((p) => p.cover.lift))).toBeCloseTo(verdict.outcome === 'jams' ? HEIGHTS.pinTop : HEIGHTS.base, 9)
    for (const { base, cover } of over) {
      if (cover.lift >= HEIGHTS.pinTop - 1e-9) continue
      expect(Math.min(...cover.holes.map((h, i) => clearance(base.pins[i] ?? h, h)))).toBeGreaterThanOrEqual(-1e-6)
    }
  })

  it('moves the bolts smoothly', () => {
    const at = (i: number) => poses[i]?.base.pins[0]?.top ?? [0, 0]
    poses.slice(1).forEach((_p, i) => { expect(Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1])).toBeLessThan(0.5) })
    expect(line.stops.at(-1)?.step.kind).toBe(verdict.outcome === 'wasteful' ? 'scrap' : 'section')
  })
})

describe('too much play', () => {
  const { line, poses } = play({ value: 0, modifier: 'M' }, open('../tests/fixtures/room-to-drill.yaml'), { min: 10.1, max: 10.6 })
  it('slides the cover until it touches on both sides, and never through a dowel', () => {
    expect(line.stops.map((s) => s.step.kind)).toEqual(['seat', 'assemble', 'play', 'play-section'])
    const gaps = poses.filter((p) => p.cover.lift === HEIGHTS.base && p.base.aside === 0).map((p) => clearance(p.base.pins[0] as never, p.cover.holes[0] as never))
    expect(Math.min(...gaps)).toBeCloseTo(0, 3)
    const shifts = poses.map((p) => p.cover.shift[0])
    // The play is 0.8 on diameter: a 10.6 hole on a 9.8 dowel, drawn 20 times larger.
    expect(Math.max(...shifts)).toBeCloseTo(8, 3)
    expect(Math.min(...shifts)).toBeCloseTo(-8, 3)
  })
})
