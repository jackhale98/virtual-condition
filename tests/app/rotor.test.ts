import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fc from 'fast-check'
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { rotorAct, rotorPlan, rotorSliders } from '../../src/app/acts/rotor'
import { rotorDirector } from '../../src/app/acts/rotor-bench'
import { JOURNALS, readRotorLive, REST, usualRotor } from '../../src/app/acts/rotor-live'
import type { RotorScene } from '../../src/app/acts/types'
import { createJudge } from '../../src/engine'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import type { Answer, Drawn } from '../../src/puzzle/schema'
import type { RotorLook } from '../../src/stage/rotor-scenery'

const puzzle = loadPuzzle(readFileSync(join(import.meta.dirname, '../../puzzles/p16-feed-pump/puzzle.yaml'), 'utf8'))
const plan = rotorPlan(puzzle)
const act = rotorAct(puzzle)
const axis = (value: number) => ({ value, datums: [{ letter: 'A-B' }] })
const [circular, total] = [(value: number): Answer => ({ 'circular-runout': axis(value) }), (value: number): Answer => ({ 'total-runout': axis(value) })]
const drawn = (seat: Answer, drum: Answer): Drawn => ({ 'seal-seat': seat, drum })

const answers: [string, Drawn][] = [
  ['the answer', drawn(circular(0.05), total(0.08))], ['nothing on the taper of the drum', drawn(circular(0.05), circular(0.08))],
  ['too much under the lip', drawn(circular(0.1), total(0.08))], ['both wrong', drawn(circular(0.3), circular(0.3))],
  ['total runout on both', drawn(total(0.05), total(0.08))], ['a drum that is held too tight', drawn(circular(0.05), total(0.03))],
]
const release = (answer: Drawn) => {
  const drawing = answerToPart(puzzle, answer)
  const verdict = createJudge(puzzle.problem)(drawing)
  const film = act.film(drawing, verdict)
  if (!film) throw new Error('Expected a release')
  return { drawing, verdict, film, note: act.verdict(verdict, drawing), sceneAt: (time: number) => film.sceneAt(time, true, false) as Extract<RotorScene, { mode: 'release' }> }
}

it('draws the shaft as long as the pump holds it, and every length in its place', () => {
  expect([plan.steps[0]?.u[0], plan.steps.at(-1)?.u[1]]).toEqual([-82.5, expect.closeTo(82.5, 9)])
  plan.steps.slice(1).forEach((s, i) => { expect(s.u[0]).toBe(plan.steps[i]?.u[1]) })
  expect(plan.surfaces.map((s) => [s.feature, s.touch, s.limit])).toEqual([['seal-seat', 'lip', 0.05], ['drum', 'sleeve', 0.08]])
})

describe('the live shaft', () => {
  const share = fc.double({ min: 0, max: 1, noNaN: true })
  const made = fc.record({
    'size seal-seat': fc.double({ min: 44.84, max: 45, noNaN: true }), 'off seal-seat': share, 'taper seal-seat': share,
    'size drum': fc.double({ min: 69.9, max: 70, noNaN: true }), 'off drum': share, 'taper drum': share, journal: share, wobble: share, hub: share, long: share,
  })
  // The picture may never show a surface outside the space that the drawing keeps it in.
  it.each(answers)('is drawn inside its zone, however it is made and turned: %s', async (_name, answer) => {
    const part = answerToPart(puzzle, answer)
    await fc.assert(fc.property(made, fc.double({ min: 0, max: 40, noNaN: true }), fc.constantFrom('seal-seat', 'drum', JOURNALS), (as, phase, view) => {
      for (const { body, zone } of readRotorLive(part, as, view, plan, phase).rings) {
        if (!zone) throw new Error('Expected a zone')
        const off = Math.hypot(body.center[0] - zone.center[0], body.center[1] - zone.center[1])
        expect(body.radius + off).toBeLessThanOrEqual(zone.outer + 1e-6)
        expect(body.radius - off).toBeGreaterThanOrEqual(zone.inner - 1e-6)
      }
    }), { numRuns: 200, seed: 16 })
  })

  it('has no zone and wanders where nothing controls a surface, and only there', () => {
    const part = answerToPart(puzzle, drawn(circular(0.05), {}))
    const at = (view: string, phase: number) => readRotorLive(part, usualRotor(part, plan), view, plan, phase)
    expect(at('drum', 0).rings.map((r) => [r.zone, r.free])).toEqual(Array(3).fill([undefined, true]))
    expect(at('seal-seat', 0).rings.every((r) => r.zone && !r.free)).toBe(true)
    // What the other surface is like is not drawn there.
    expect(at('drum', 0).look.pieces[1]?.radius).toEqual([expect.closeTo(11.25, 9), expect.closeTo(11.25, 9)])
  })

  it('says what every rule is at', () => {
    const part = answerToPart(puzzle, drawn(circular(0.05), total(0.08)))
    const all = { ...usualRotor(part, plan), 'off seal-seat': 1, 'taper seal-seat': 1, 'off drum': 1, 'taper drum': 1, journal: 1, wobble: 1, hub: -1, long: 1 }
    const readouts = ['seal-seat', 'drum', JOURNALS, REST].map((view) => rotorSliders(view, part, all, plan, false).map((s) => s.readout))
    expect(readouts).toEqual([['⌀44.92', '0.050', '0.080'], ['⌀69.95', '0.080', '0.000'], ['⌀35.000', '0.010'], ['0.25 in', '0.25 out']])
  })

  it('has a view for everything on the sheet, and says which of them are about one surface', () => {
    expect(act.views.map((v) => [v.label, v.on])).toEqual([['Seal seat', 'seal-seat'], ['Drum', 'drum'], ['Journals A, B', undefined], ['The rest', undefined]])
    expect([act.viewOf('total-runout', true, 'left-journal'), act.viewOf('profile-of-a-surface', true), act.viewOf('total-runout', false, 'drum')]).toEqual([JOURNALS, REST, 'drum'])
  })
})

describe('what the shop writes about a shaft with two surfaces', () => {
  it('names the surface that failed, and says when it is the taper', () => {
    const taper = release(drawn(circular(0.05), circular(0.08))).note
    expect(taper.title).toBe('The drum rubs')
    expect(taper.lines.slice(1)).toEqual(['No ring of the drum moves more than 0.08. But one end is larger than the other, so along all of it that makes 0.13. The bushing allows 0.08.'])
    const lip = release(drawn(circular(0.1), total(0.08))).note
    expect(lip.title).toBe('The seal leaks')
    expect(lip.lines.slice(1)).toEqual(['The seal seat moves 0.1 under the lip of the seal, which allows 0.05.'])
    expect(release(drawn(circular(0.3), circular(0.3))).note.lines).toHaveLength(3)
  })

  it('says which surface it cannot make, when a drawing is sent back', () => {
    const back = (seat: Answer, drum: Answer) => {
      const drawing = answerToPart(puzzle, drawn(seat, drum))
      return act.verdict(createJudge(puzzle.problem)(drawing), drawing)
    }
    expect(back(circular(0.05), {}).lines[0]).toMatch(/^The drum is not fully controlled/)
    expect(back({}, {}).lines[0]).toMatch(/^The seal seat and the drum are not fully controlled/)
    expect(back({ 'circular-runout': { value: 0.05, diameter: true, datums: [{ letter: 'A-B' }] } }, total(0.08)).lines[0]).toMatch(/^On the seal seat: .*diameter symbol/)
  })

  it('says how a scrapped shaft missed the drawing', () => {
    const [seat, drum] = [release(drawn(total(0.05), total(0.08))).note, release(drawn(circular(0.05), total(0.03))).note]
    expect(seat.lines[1]).toMatch(/^But inspection scrapped \d+ of every 100 good ones\. On this one the seal seat moves 0\.0\d+ under the lip of the seal, but 0\.\d+ over its whole length, and you allow 0\.05\.$/)
    expect(drum.lines[1]).toMatch(/On this one the drum moves 0\.0\d+, which is fine for the bushing, but you allow only 0\.03\.$/)
  })
})

describe('the release of a shaft with two surfaces', () => {
  it.each(answers)('checks each surface by itself, runs the pump and then cuts it open: %s', (_name, answer) => {
    const { film } = release(answer)
    expect(film.stops.map((s) => s.label).slice(0, 5)).toEqual(['Seat on A-B', 'Check seal seat', 'Check drum', 'In the pump', 'Cut it'])
    for (const { step } of film.stops) expect(act.step(step)).toMatch(/\.$/)
  })

  it('looks at the end that falls short the most', () => {
    const spots = rotorDirector.spots(plan)
    for (const [answer, name] of [[answers[2]?.[1], /^Seal seat/], [answers[1]?.[1], /^Drum/], [answers[4]?.[1], /^Seal seat/], [answers[5]?.[1], /^Drum/]] as const) {
      const { sceneAt, film } = release(answer as Drawn)
      const scene = sceneAt(0)
      expect(spots[scene.focus]?.name).toMatch(name)
      // The lens turns red in the pump if this surface fails, and never for a shaft that works.
      const reds = Array.from({ length: 200 }, (_, i) => rotorDirector.moment(sceneAt((i / 200) * film.duration), 0).lens(scene.focus)).filter((l) => l && 'bad' in l && l.bad)
      expect(reds.length > 0).toBe(answer === answers[2]?.[1] || answer === answers[1]?.[1])
    }
  })

  it('shows on the cut face what it says in numbers', () => {
    const { sceneAt, film } = release(drawn(circular(0.05), circular(0.08)))
    const { shape } = sceneAt(0)
    const { look } = rotorDirector.moment(sceneAt(film.duration - 0.05), 0)
    const drum = shape.surfaceOf('drum')
    expect(look.short.length).toBeGreaterThan(0)
    for (const { u } of look.short) expect(u[0] >= drum.u[0] - 1e-9 && u[1] <= drum.u[1] + 1e-9).toBe(true)
    // It moves 0.05 too much, and that is how deep the red is at its deepest.
    expect(Math.max(...look.short.flatMap(({ from, to }) => from.map((f, i) => Math.abs(f - (to[i] as number)))))).toBeCloseTo(0.05 * shape.factor, 2)
  })
})

it('turns the coupling with the shaft, and carries what is on the shaft at its height', () => {
  const { film, sceneAt } = release(drawn(circular(0.05), total(0.08)))
  const scenery = rotorDirector.scenery(plan)
  const works = film.stops.find((s) => s.step.kind === 'work')
  let turning = 0
  for (let t = (works?.at ?? 0) - 11; t < (works?.at ?? 0); t += 0.13) {
    const { look } = rotorDirector.moment(sceneAt(t), 0)
    scenery.build(look, () => undefined)
    const [shaft, hub, wheels] = [scenery.objects[0], ...['hub', 'wheels'].map((n) => scenery.objects[3]?.getObjectByName(n))]
    if (!shaft || !hub || !wheels) throw new Error('Something is missing')
    if (!look.machine || look.machine.aside > 0.001) continue
    // Both ways round, a turn is the same one.
    expect([t.toFixed(2), Math.abs(shaft.quaternion.dot(hub.quaternion))]).toEqual([t.toFixed(2), expect.closeTo(1, 6)])
    expect([t.toFixed(2), wheels.position.z]).toEqual([t.toFixed(2), expect.closeTo(shaft.position.z - plan.machine.holds.foot, 6)])
    if (look.machine.run > 0.01 && look.machine.run < 0.9) turning++
  }
  expect(turning).toBeGreaterThan(20)
})

/** Builds one moment as the stage would, then measures from the point of the dial straight down to the shaft as it is drawn. */
function gapUnderDial(scenery: ReturnType<typeof rotorDirector.scenery>, look: RotorLook): number | undefined {
  scenery.build(look, () => undefined)
  const [shaft, dial] = [scenery.objects[0], scenery.objects.at(-1)]
  const point = dial?.getObjectByName('point')
  if (!shaft || !dial?.visible || !point) return undefined
  for (const o of [shaft, dial]) o.updateMatrixWorld(true)
  const at = new THREE.Box3().setFromObject(point, true)
  const middle = at.getCenter(new THREE.Vector3())
  const hit = new THREE.Raycaster(new THREE.Vector3(middle.x, middle.y, 200), new THREE.Vector3(0, 0, -1)).intersectObject(shaft, true).find((h) => h.object.name !== 'chalk')
  return hit ? at.min.z - hit.point.z : undefined
}

describe('the dial indicator and the shaft, as drawn', () => {
  it.each(answers)('stays on each surface, and goes over the shoulders between them: %s', (_name, answer) => {
    const { film, sceneAt } = release(answer)
    const scenery = rotorDirector.scenery(plan)
    const checks = film.stops.filter((s) => s.step.kind === 'indicate')
    const touched = new Map<string, number[]>()
    let last: number | undefined
    let from: number | undefined
    let above: string | undefined
    for (let t = 0; t <= (checks.at(-1)?.at ?? 0); t += 1 / 30) {
      const { look } = rotorDirector.moment(sceneAt(t), 0)
      const [gap, probe] = [gapUnderDial(scenery, look), look.probe?.at]
      if (gap === undefined || !probe || probe.aside !== 0) { last = from = undefined; continue }
      const on = plan.surfaces.find((s) => probe.u > s.u[0] && probe.u < s.u[1])
      if (probe.lift === 0) {
        if (!on) throw new Error('The point is not on a surface that is checked')
        touched.set(on.feature, [...(touched.get(on.feature) ?? []), probe.needle])
        expect([t.toFixed(2), Math.abs(gap) < 0.05 ? 'touches' : gap]).toEqual([t.toFixed(2), 'touches'])
      } else expect([t.toFixed(2), gap > -0.05 ? 'clear' : gap]).toEqual([t.toFixed(2), 'clear'])
      if (last !== undefined && on && above === on.feature) expect([t.toFixed(2), Math.abs(gap - last) < 3 ? 'smooth' : gap - last]).toEqual([t.toFixed(2), 'smooth'])
      // It only goes somewhere else on the shaft while it is well above it.
      if (from !== undefined && !on) expect([t.toFixed(2), gap > 5]).toEqual([t.toFixed(2), true])
      ;[last, from, above] = [gap, probe.u, on?.feature]
    }
    for (const { step } of checks) {
      if (step.kind !== 'indicate') continue
      const needles = touched.get(step.feature ?? '') ?? []
      expect(needles.length).toBeGreaterThan(25)
      // The needle covers what the surface really moves, as a share of the 120 degrees that are allowed.
      expect(((Math.max(...needles) - Math.min(...needles)) * 180) / Math.PI / 120).toBeCloseTo(step.reading / step.allowed, 1)
    }
  })

  it.each([...answers, ['no frame yet', drawn({}, {})] as [string, Drawn]])('stays on the surface in the live view: %s', (_name, answer) => {
    const part = answerToPart(puzzle, answer)
    for (const view of ['seal-seat', 'drum']) {
      for (const chosen of [{}, { [`off ${view}`]: 1, [`taper ${view}`]: 1 }, { [`off ${view}`]: 0, [`taper ${view}`]: 1 }]) {
        const scene = act.desk(part, view, chosen, false).scene as Extract<RotorScene, { mode: 'live' }>
        const scenery = rotorDirector.scenery(plan)
        for (let phase = 0; phase < 6.3; phase += 0.15) {
          const gap = gapUnderDial(scenery, rotorDirector.moment(scene, phase).look)
          expect([phase.toFixed(1), gap !== undefined && Math.abs(gap) < 0.05 ? 'touches' : gap]).toEqual([phase.toFixed(1), 'touches'])
        }
      }
    }
  })
})
