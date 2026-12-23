import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createJudge, releaseSteps, requireFeature, type Vec2 } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import { EDGE_HEIGHTS, makeEdgeFilm } from '../../src/stage/edge-film'
import { edgeFactor, edgeShape, offsetAt, traceEdge } from '../../src/stage/edge-shape'

const load = (id: string) => loadPuzzle(readFileSync(join(import.meta.dirname, `../../puzzles/${id}/puzzle.yaml`), 'utf8'))
const flush = load('p13-flush-edge')
const edge = requireFeature(flush.problem.reference, 'edge', 'edge')
const near = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1])

describe('an edge as it is drawn', () => {
  const along = traceEdge(edge.stations)

  it('visits every station, in order, and points outward all the way', () => {
    edge.stations.forEach((p, i) => { expect(along.find((a) => a.station === i)?.at).toEqual(p) })
    expect(along[0]?.out).toEqual([1, 0])
    expect(along.at(-1)?.out).toEqual([0, 1])
    for (const { at, out } of along) {
      expect(Math.hypot(...out)).toBeCloseTo(1, 12)
      // Away from the corner where the stops meet.
      expect(at[0] * out[0] + at[1] * out[1]).toBeGreaterThan(0)
    }
  })

  // This is what keeps the picture honest: a step looks too large exactly when it is too large.
  it('magnifies the step between two edges exactly like the edges', async () => {
    const shape = edgeShape(edge, 20)
    await fc.assert(fc.property(fc.array(fc.double({ min: -0.5, max: 0.5, noNaN: true }), { minLength: 30, maxLength: 30 }), (numbers) => {
      const [own, other] = [numbers.slice(0, 15), numbers.slice(15)]
      const [a, b] = [own, other].map((state) => shape.line((s) => offsetAt(state, s))) as [Vec2[], Vec2[]]
      along.forEach(({ out, station }, i) => {
        const [p, q] = [a[i] as Vec2, b[i] as Vec2]
        const shown = (p[0] - q[0]) * out[0] + (p[1] - q[1]) * out[1]
        expect(shown).toBeCloseTo(20 * (offsetAt(own, station) - offsetAt(other, station)), 9)
      })
    }), { numRuns: 60, seed: 5 })
  })

  it('never curves past the stations it joins', () => {
    const state = [0, 0.4, -0.2, 0.1]
    for (let s = 0; s <= 3; s += 0.01) {
      const ends = [state[Math.floor(s)] ?? 0, state[Math.min(3, Math.ceil(s))] ?? 0]
      expect(offsetAt(state, s)).toBeGreaterThanOrEqual(Math.min(...ends) - 1e-12)
      expect(offsetAt(state, s)).toBeLessThanOrEqual(Math.max(...ends) + 1e-12)
    }
  })

  it('closes the plate against both stops, however its edge has moved', () => {
    const shape = edgeShape(edge, 20)
    const [corner, onLong, onEnd] = ([[0, 0], [100, 0], [0, 80]] as Vec2[]).map(shape.toStage) as [Vec2, Vec2, Vec2]
    const plain = shape.outline(shape.line(() => 0))
    expect(near(plain[0] as Vec2, corner)).toBeLessThan(1e-9)
    expect(near(plain[1] as Vec2, onLong)).toBeLessThan(1e-9)
    expect(near(plain.at(-1) as Vec2, onEnd)).toBeLessThan(1e-9)
    const moved = shape.outline(shape.line(() => 0.2, { x: 3, y: -4, turn: 0.05 }))
    // Still on the line of each stop.
    expect(moved[1]?.[0]).toBeCloseTo(onLong[0], 9)
    expect(moved.at(-1)?.[1]).toBeCloseTo(onEnd[1], 9)
  })

  it('turns the free corner toward the viewer', () => {
    const { toStage } = edgeShape(edge, 20)
    const [x, y] = toStage([100, 80])
    expect(x).toBeGreaterThan(0)
    expect(y).toBeLessThan(0)
  })

  it('draws large values with a smaller factor', () => {
    expect([0.2, 0.5, 0.51, 1, 3, 40].map((v) => edgeFactor(v))).toEqual([20, 20, 10, 10, 2, 1])
  })
})

function play(id: string, profile: { value: number; unequal?: number }) {
  const puzzle = load(id)
  const drawing = answerToPart(puzzle, { 'profile-of-a-surface': { datums: ['A', 'B', 'C'].map((letter) => ({ letter })), ...profile } })
  const verdict = createJudge(puzzle.problem)(drawing)
  if (verdict.worst?.type !== 'max-step') throw new Error('Expected a worst step')
  const film = makeEdgeFilm({ steps: releaseSteps(drawing, 'edge', verdict), worst: verdict.worst, edge, factor: 20, normals: { A: 'z', B: 'y', C: 'x' } })
  return { film, verdict, poses: Array.from({ length: 1001 }, (_, i) => film.poseAt((i / 1000) * film.duration)) }
}

const films = [['solved', 'p13-flush-edge', { value: 0.4 }], ['too large', 'p13-flush-edge', { value: 0.6 }], ['too large by the smallest step there is', 'p13-flush-edge', { value: 0.401 }], ['wasteful', 'p13-flush-edge', { value: 0.2 }], ['one-sided', 'p14-never-proud', { value: 0.4, unequal: 0 }], ['wasteful, one-sided', 'p14-never-proud', { value: 0.2, unequal: 0 }]] as const

describe.each(films)('film of a step: %s', (_name, id, profile) => {
  const { film, poses, verdict } = play(id, profile)

  it('goes down on the face first, then onto each stop', () => {
    const { base } = EDGE_HEIGHTS
    const first = (test: (p: (typeof poses)[number]) => boolean, from = 0) => poses.findIndex((p, i) => i >= from && test(p))
    const down = first((p) => p.cover.lift <= base)
    const [long, end] = [first((p) => p.cover.slide[1] <= 0, down), first((p) => p.cover.slide[0] <= 0, down)]
    expect(poses[down]?.cover.slide.every((d) => d > 10)).toBe(true)
    expect(0 < down && down < long && long < end).toBe(true)
    expect(film.stops.slice(0, 3).map((s) => film.poseAt(s.at).left)).toEqual([3, 1, 0])
  })

  it('counts movements down and never back up', () => {
    poses.forEach((p, i) => { expect(p.left).toBeLessThanOrEqual(poses[i - 1]?.left ?? 6) })
  })

  it('shows red only when the step is past its limit', () => {
    expect(poses.some((p) => p.clash > 0)).toBe(verdict.outcome === 'jams')
  })

  it('cuts the parts open only once the cover is home, and closes them before anything moves', () => {
    for (const p of poses) if (p.cut) expect([p.cover.lift, ...p.cover.slide, p.cover.aside]).toEqual([EDGE_HEIGHTS.base, 0, 0, 0])
  })

  it('changes one cover for another only while it is out of sight', () => {
    expect(new Set(poses.map((p) => p.cover.outline)).size).toBe(verdict.outcome === 'wasteful' ? 2 : 1)
    poses.forEach((pose, i) => {
      const before = poses[i - 1]
      if (!before || before.cover.outline === pose.cover.outline) return
      expect(before.cover.aside).toBeGreaterThan(0.98)
      expect(pose.cover.aside).toBeLessThan(-0.98)
    })
  })

  it('has one named stop for each step and ends on the last', () => {
    expect(film.stops.at(-1)?.at).toBe(film.duration)
    expect(film.stops.every((s) => s.label.length > 0)).toBe(true)
  })
})
