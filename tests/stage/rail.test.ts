import * as fc from 'fast-check'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { railDirector } from '../../src/app/acts/rail-bench'
import { railAct } from '../../src/app/acts/rail'
import type { RailScene } from '../../src/app/acts/types'
import { entries } from '../../src/app/puzzles'
import { createJudge, createTrial, type Vec2, wallAround } from '../../src/engine'
import { railOf } from '../../src/parts/rails'
import { answerToPart } from '../../src/puzzle/load'
import { drifted, offOf } from '../../src/stage/rail-shape'
import { RailScenery } from '../../src/stage/rail-scenery'
import { tube } from '../../src/stage/solids'
import { volume } from './volume'

const puzzle = entries.map((e) => e.puzzle).find((p) => railOf(p.problem.reference))
if (!puzzle) throw new Error('No puzzle with a rail')
const { quotes = [], problem } = puzzle
const act = railAct(puzzle)
const judge = createJudge(problem)
const live = (view: string, chosen: Record<string, number>) => act.desk(answerToPart(puzzle, puzzle.reference), view, chosen, false).scene as Extract<RailScene, { mode: 'live' }>
const { shape, plan } = live('bore', {})
const { body, limit } = plan
const outside = body.outside.size.min

/** Everything that can be seen of the rail itself, on the bench. */
const boxOf = (scenery: RailScenery) => {
  const [rail] = scenery.objects
  rail?.updateMatrixWorld(true)
  const box = new THREE.Box3()
  rail?.traverseVisible((o) => { if (o instanceof THREE.Mesh) box.expandByObject(o as THREE.Mesh, true) })
  return box
}

/** How high the bar under the feet is. It is the one that is as long as from foot to foot. */
const topOf = (scenery: RailScenery) => {
  const [, fixture] = scenery.objects
  fixture?.updateMatrixWorld(true)
  return Math.max(...(fixture?.children ?? []).filter((c) => c.position.z !== 0).map((c) => new THREE.Box3().setFromObject(c, true).max.z))
}

describe('a tube', () => {
  /** Drawn with 72 straight pieces, not as a true circle. Cut open, it has as many for half of it. */
  const area = (r: number, pieces = 72) => (pieces / 2) * r * r * Math.sin((2 * Math.PI) / pieces)
  const whole = (t: ReturnType<typeof tube>) => volume(t) + volume({ body: t.lining })

  it('is closed all around, and half of it is left once it is cut open', () => {
    const straight = { u: [-50, 50] as const, radius: 14, bore: 5, up: [0, 0] as const }
    expect(whole(tube(straight, [1, 0], [0, 1]))).toBeCloseTo(100 * (area(14) - area(5)), 1)
    expect(whole(tube(straight, [1, 0], [0, 1], true))).toBeCloseTo(50 * (area(14, 144) - area(5, 144)), 1)
  })

  it('keeps all of its metal when the bore runs off to one side', () => {
    const [a, b] = [[0, 0], [0, 6]].map((up) => whole(tube({ u: [-50, 50], radius: 14, bore: 5, up: up as unknown as Vec2 }, [0.6, 0.8], [-0.8, 0.6])))
    expect(a).toBeCloseTo(b ?? 0, 3)
  })
})

describe('how a bore is drawn', () => {
  it('reaches past the circle around it exactly when the wall is too thin', async () => {
    await fc.assert(fc.property(fc.double({ min: body.bore.size.min, max: body.bore.size.max, noNaN: true }), fc.double({ min: 0, max: shape.most, noNaN: true }), (size, off) => {
      const { radius, up } = shape.drilled(size, off)
      const [spare, real] = [shape.keep - radius - up[1], wallAround(outside, drifted(size, off)) - limit]
      expect(spare).toBeCloseTo(shape.factor * real, 6)
      // Whatever the sliders make of it, it never breaks out of the metal.
      expect(radius + up[1]).toBeLessThan(outside / 2 - 0.5)
      expect(up[0]).toBe(0)
    }))
  })

  it.each(quotes.map((q) => [q.from, q] as const))('shows the worst rail from %s as one that drifted, which that drawing still passes and which has the same wall', (_from, { answer }) => {
    const drawing = answerToPart(puzzle, answer)
    const { worst } = judge(drawing)
    if (worst?.type !== 'min-wall') throw new Error('No wall')
    const shown = drifted(worst.state.size, offOf(worst.state) - 1e-9)
    expect(createTrial(problem)(drawing, { kind: 'cylinders', cylinders: [shown] }).passes).toBe(true)
    expect(wallAround(outside, shown)).toBeCloseTo(worst.wall, 6)
  })
})

describe('the rail on the bench', () => {
  const scenery = new RailScenery(body, plan.machine)
  const nothing = () => undefined

  it('stands on its feet, and has its cut open side toward the viewer', () => {
    scenery.build(railDirector.moment(live('bore', { size: 10.3, off: 0.3 }), 0).look, nothing)
    const box = boxOf(scenery)
    expect(box.min.z).toBeCloseTo(0, 6)
    expect(box.max.z).toBeCloseTo(body.feet.down + body.outlets.up, 6)
  })

  it.each([['outside', 'long'], ['outside', 'outside'], ['end', 'end'], ['feet', 'feet'], ['outlets', 'outlets']])('changes in the view "%s" with the rule "%s"', (view, key) => {
    const spans = [0, 1].map((value) => {
      scenery.build(railDirector.moment(live(view, { [key]: value }), 0).look, nothing)
      const [rail] = scenery.objects
      const points: number[] = []
      rail?.traverseVisible((o) => { if (o instanceof THREE.Mesh) points.push(...(((o as THREE.Mesh).geometry.getAttribute('position') as THREE.BufferAttribute | undefined)?.array ?? [])) })
      expect(points.every(Number.isFinite)).toBe(true)
      return points
    })
    const [before = [], after = []] = spans
    expect(after).toHaveLength(before.length)
    expect(Math.max(...before.map((p, i) => Math.abs(p - (after[i] ?? 0))))).toBeGreaterThan(1)
  })

  it.each(quotes.map((q) => [q.from, q] as const))('never goes through the bench or the engine in the film of %s', (_from, { answer }) => {
    const drawing = answerToPart(puzzle, answer)
    const film = act.film(drawing, judge(drawing))
    if (!film) throw new Error('No film')
    for (let i = 0; i <= 60; i++) {
      const scene = film.sceneAt((i / 60) * film.duration, false, false) as Extract<RailScene, { mode: 'release' }>
      const { look } = railDirector.moment(scene, 0)
      scenery.build(look, nothing)
      if (Math.abs(look.pose.rail.aside) >= 1) continue
      const { min } = boxOf(scenery)
      expect(min.z).toBeGreaterThan(-0.5)
      if (Math.abs(look.pose.fixture.aside) < 0.4) expect(min.z).toBeGreaterThanOrEqual(topOf(scenery) - 1e-3)
      if (Math.abs(look.pose.machine.aside) < 0.4) expect(min.z).toBeGreaterThanOrEqual(plan.machine.holds.foot - 1e-6)
    }
  })
})
