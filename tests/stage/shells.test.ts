import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { shapeFor } from '../../src/app/acts/shells-live'
import { shellsAct, shellsPlan } from '../../src/app/acts/shells'
import type { ShellsScene } from '../../src/app/acts/types'
import { entries } from '../../src/app/puzzles'
import { createJudge, type Vec2 } from '../../src/engine'
import { answerToPart } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import { closed, grown, restsAt } from '../../src/stage/shells-shape'
import { matrixOf, ShellsScenery } from '../../src/stage/shells-scenery'

const puzzles = entries.map((e) => e.puzzle).filter((p) => p.problem.requirements.some((r) => r.type === 'closes-on'))
const [puzzle] = puzzles
if (!puzzle) throw new Error('No puzzle with two halves')
const [feature] = puzzle.problem.player.features
const answer = (value: number, unequal?: number): Answer => ({ 'profile-of-a-surface': { value, ...(unequal !== undefined && { unequal }), datums: ['A', 'B', 'C'].map((letter) => ({ letter })) } })
const act = shellsAct(puzzle)
const judge = createJudge(puzzle.problem)
const circle = (r: number): Vec2[] => Array.from({ length: 61 }, (_, i) => [r * Math.cos((i / 60) * Math.PI), -r * Math.sin((i / 60) * Math.PI)])

describe('something round between two halves', () => {
  it('lies on the bottom of a groove that is wider, and on the rims of one that is narrower', () => {
    expect(restsAt(circle(20), 18)).toBeCloseTo(-2, 9)
    // On the rims of a groove of 18, a circle of 20 has its middle this far above them.
    expect(restsAt(circle(18), 20)).toBeCloseTo(Math.sqrt(400 - 324), 6)
    expect(closed(circle(20), circle(20), 18)).toMatchObject({ open: 0 })
    expect(closed(circle(18), circle(18), 20).open).toBeCloseTo(2 * Math.sqrt(400 - 324), 6)
  })

  it('keeps the shape of the housing when its outside grows', () => {
    const { body } = shellsPlan(puzzle.problem.reference)
    const [more, less] = [grown(body.half, 1), grown(body.half, -1)]
    expect(more.barrel.wide - less.barrel.wide).toBeCloseTo(4, 9)
    expect(more.grip).toHaveLength(body.half.grip.length)
    expect(grown(body.half, 0).grip.map(([x, y]) => [x, y])).toEqual(body.half.grip.map(([x, y]) => [x, y]))
  })
})

describe.each<[string, Answer, string]>([
  ['solved', puzzle.reference, 'sort'], ['wasteful', answer(0.12, 0.02), 'sort'], ['too tight', answer(0.2), 'shut'], ['too loose', answer(0.3, 0.05), 'work'],
])('the film of two halves that are %s', (_name, given, tells) => {
  const drawing = answerToPart(puzzle, given)
  const film = act.film(drawing, judge(drawing))
  if (!film) throw new Error('No film')
  const scene = film.sceneAt(0, false, false) as Extract<ShellsScene, { mode: 'release' }>
  const { shape, worst } = scene
  const radius = shape.drawn(worst.size / 2)
  const poses = Array.from({ length: 801 }, (_, i) => scene.timeline.poseAt((i / 800) * film.duration))
  const [lower] = shape.arcs({ offsets: worst.halves[0] })
  const [upper] = shape.arcs({ offsets: worst.halves[1] })

  it('stops the skip button where the outcome shows', () => { expect(film.tells?.step.kind).toBe(tells) })

  it('never puts the motor into either half', () => {
    let near = Infinity
    for (const { motor, mate, own, aside } of poses) {
      if (own.over > 0 || own.up > 0 || Math.abs(aside) >= 1) continue
      const [s, z] = [motor.off[0], motor.off[1] + motor.up]
      for (const [x, y] of lower) near = Math.min(near, Math.hypot(x - s, y - z) - radius)
      if (mate.aside === 0) for (const [x, y] of upper) near = Math.min(near, Math.hypot(x - s, mate.up - y - z) - radius)
    }
    // It touches, and goes no further. The arcs are drawn with straight pieces, so a touch can be a hair deep.
    expect(near).toBeGreaterThan(-0.03)
    expect(near).toBeLessThan(0.05)
  })

  it('closes the halves only when they really meet', () => {
    const least = Math.min(...poses.filter((p) => p.mate.aside === 0).map((p) => p.mate.up))
    if (worst.why === 'tight' && worst.margin < -1e-6) expect(least).toBeGreaterThan(1)
    else expect(least).toBeCloseTo(0, 9)
  })

  it('moves smoothly', () => {
    poses.slice(1).forEach((p, i) => {
      const q = poses[i] as typeof p
      expect(Math.abs(p.lift - q.lift)).toBeLessThan(14)
      expect(Math.abs(p.roll - q.roll)).toBeLessThan(0.12)
      expect(Math.abs(p.own.over - q.own.over)).toBeLessThan(0.12)
    })
  })

  it('never lets the drill go through the bench', () => {
    const scenery = new ShellsScenery(scene.plan)
    for (const pose of poses.filter((_p, i) => i % 40 === 0)) {
      if (Math.abs(pose.aside) >= 1) continue
      scenery.build({ pose, shape, own: { offsets: worst.halves[0] }, mate: { offsets: worst.halves[1] }, motor: radius }, () => undefined)
      const [drill] = scenery.objects
      drill?.updateMatrixWorld(true)
      const box = new THREE.Box3()
      drill?.traverseVisible((o) => { if (o instanceof THREE.Mesh) box.expandByObject(o as THREE.Mesh, true) })
      expect(box.min.z).toBeGreaterThan(-0.6)
    }
  })
})

describe('a half as a solid', () => {
  const plan = shellsPlan(puzzle.problem.reference)
  const shape = shapeFor(puzzle.problem.reference, feature, { ...plan, motor: { min: 35.95, max: 36 } })

  it('stands upright with the motor level', () => {
    const film = act.film(answerToPart(puzzle, puzzle.reference), judge(answerToPart(puzzle, puzzle.reference)))
    const scene = film?.sceneAt(0, false, false) as Extract<ShellsScene, { mode: 'release' }>
    const upright = Array.from({ length: 400 }, (_, i) => scene.timeline.poseAt((i / 400) * (film?.duration ?? 0))).find((p) => p.roll === 1 && p.battery === 0)
    if (!upright) throw new Error('It never stands')
    const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(matrixOf(upright))
    expect(at(50, 0, 0).z).toBeCloseTo(at(-50, 0, 0).z, 9)
    // The foot is down, and as high as the battery is tall.
    const foot = Math.min(...plan.body.half.grip.map((p) => p[1])) - plan.body.cradle.at
    expect(at(0, foot, 0).z).toBeCloseTo(26, 6)
  })

  it('has a wall left around the largest groove in the picture', () => {
    const deepest = shape.drawn(plan.body.cradle.radius + 0.15)
    expect(deepest).toBeLessThan(Math.min(plan.body.half.barrel.wide / 2, plan.body.high) - 1)
  })
})
