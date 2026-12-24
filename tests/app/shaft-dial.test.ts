import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { shaftAct } from '../../src/app/acts/shaft'
import { shaftDirector } from '../../src/app/acts/shaft-bench'
import type { ShaftScene } from '../../src/app/acts/types'
import { createJudge } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer } from '../../src/puzzle/schema'
import type { ShaftLook } from '../../src/stage/shaft-scenery'

const load = (path: string) => loadPuzzle(readFileSync(join(import.meta.dirname, `../${path}.yaml`), 'utf8'))
const [wiped, sealed] = [load('../puzzles/p15-wiped-roller/puzzle'), load('fixtures/seal-line')]
const axis = (value: number) => ({ value, datums: [{ letter: 'A-B' }] })

/** Builds one moment as the stage would, then measures from the point of the dial straight down to the roller as it is drawn. */
function gapUnderDial(scenery: ReturnType<typeof shaftDirector.scenery>, look: ShaftLook): number | undefined {
  scenery.build(look, () => undefined)
  const [shaft, dial] = [scenery.objects[0], scenery.objects.at(-1)]
  const point = dial?.getObjectByName('point')
  if (!shaft || !dial?.visible || !point) return undefined
  for (const o of scenery.objects) o.updateMatrixWorld(true)
  const at = new THREE.Box3().setFromObject(point, true)
  const middle = at.getCenter(new THREE.Vector3())
  // The chalk line is paint. It lies a hair over the metal.
  const hit = new THREE.Raycaster(new THREE.Vector3(middle.x, middle.y, 200), new THREE.Vector3(0, 0, -1)).intersectObject(shaft, true).find((h) => h.object.name !== 'chalk')
  return hit ? at.min.z - hit.point.z : undefined
}

const films: [string, typeof wiped, Answer][] = [
  ['the answer to puzzle 15', wiped, { 'total-runout': axis(0.05) }], ['too much total runout', wiped, { 'total-runout': axis(0.3) }],
  ['circular runout, which allows a taper', wiped, { 'circular-runout': axis(0.05) }], ['too tight', wiped, { 'total-runout': axis(0.02) }],
  ['under the lip of a seal', sealed, { 'circular-runout': axis(0.05) }], ['too much circular runout', sealed, { 'circular-runout': axis(0.2) }],
  ['total runout under a lip', sealed, { 'total-runout': axis(0.05) }],
]

describe('the dial indicator and the roller, as drawn', () => {
  it.each(films)('stays on the surface through the release: %s', (_name, puzzle, answer) => {
    const act = shaftAct(puzzle)
    const drawing = answerToPart(puzzle, answer)
    const film = act.film(drawing, createJudge(puzzle.problem)(drawing))
    if (!film) throw new Error('Expected a release')
    let scenery: ReturnType<typeof shaftDirector.scenery> | undefined
    let touching = 0
    let last: number | undefined
    const needles: number[] = []
    for (let t = 0; t <= film.duration; t += 1 / 30) {
      const scene = film.sceneAt(t, true, false) as Extract<ShaftScene, { mode: 'release' }>
      scenery ??= shaftDirector.scenery(scene.plan)
      const { look } = shaftDirector.moment(scene, 0)
      const gap = gapUnderDial(scenery, look)
      const { probe } = look
      if (gap === undefined || !probe || probe.aside !== 0) { last = undefined; continue }
      if (probe.lift === 0) {
        touching++
        needles.push(probe.needle)
        expect([t.toFixed(2), Math.abs(gap) < 0.05 ? 'touches' : gap]).toEqual([t.toFixed(2), 'touches'])
      } else expect([t.toFixed(2), gap > -0.05 ? 'clear' : gap]).toEqual([t.toFixed(2), 'clear'])
      // It comes down on to the surface without a jump.
      if (last !== undefined) expect([t.toFixed(2), Math.abs(gap - last) < 2.5 ? 'smooth' : gap - last]).toEqual([t.toFixed(2), 'smooth'])
      last = gap
    }
    expect(touching).toBeGreaterThan(30)
    // The needle covers what the surface really moves, as a share of the 120 degrees that are allowed.
    const most = Math.max(...film.stops.flatMap(({ step }) => (step.kind === 'indicate' ? [step.reading / step.allowed] : [])))
    expect(((Math.max(...needles) - Math.min(...needles)) * 180) / Math.PI / 120).toBeCloseTo(most, 1)
  })

  it.each([...films, ['no frame yet', wiped, {}] as (typeof films)[number]])('stays on the surface in the live view: %s', (_name, puzzle, answer) => {
    const act = shaftAct(puzzle)
    const drawing = answerToPart(puzzle, answer)
    for (const chosen of [{}, { off: 1, taper: 1 }, { off: 0, taper: 1, size: 29.95 }, { off: 1, size: 29.9 }]) {
      const { scene } = act.desk(drawing, 'surface', chosen, false)
      const own = scene as Extract<ShaftScene, { mode: 'live' }>
      const scenery = shaftDirector.scenery(own.plan)
      for (let phase = 0; phase < 6.3; phase += 0.1) {
        const gap = gapUnderDial(scenery, shaftDirector.moment(own, phase).look)
        expect([phase.toFixed(1), gap !== undefined && Math.abs(gap) < 0.05 ? 'touches' : gap]).toEqual([phase.toFixed(1), 'touches'])
      }
    }
  })
})
