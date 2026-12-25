import type { Section } from '../../engine'
import { fateOf, STAND } from '../../stage/rotor-film'
import { onRotor, type RotorLook, RotorScenery } from '../../stage/rotor-scenery'
import type { RotorPlan } from '../../stage/rotor-shape'
import { extremes, sectionAt, topOf, zeroOf } from '../../stage/shaft-shape'
import type { Point3 } from '../../stage/stage'
import { onBench } from '../../stage/view'
import type { LensView } from '../Lens'
import type { Director, Moment, Spot } from './director'
import { JOURNALS, probeOn, readRotorLive, REST, restOf } from './rotor-live'
import { spotsOf } from './rotor-spots'
import type { RotorScene } from './types'

export const rotorDirector: Director<RotorScene, RotorLook> = {
  scenery: (plan) => new RotorScenery(plan),
  spots: spotsOf,
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** How far around the axis the lens sees: all of a ring this large, with room for its zone. */
const reachOf = (radius: number) => radius + 6

const above = (u: number, v: number, z: number): Point3 => [...onBench([u, v]), z]

/** Letters at the outer ends of the two journals. */
const flags = ({ letters, steps }: RotorPlan, height: number): Moment<RotorLook>['flags'] => letters.map((letter, i) => {
  const { u, radius } = steps.at(i ? -1 : 0) as RotorPlan['steps'][number]
  return { letter, at: onRotor(i ? u[1] - 4 : u[0] + 4, [0, radius + 0.5], height) }
})

function liveMoment({ part, made, view, plan }: Extract<RotorScene, { mode: 'live' }>, phase: number): Moment<RotorLook> {
  const { look, rings } = readRotorLive(part, made, view, plan, phase)
  const { height } = look
  const surface = plan.surfaces.find((s) => s.feature === view)
  const [first, last] = [plan.steps[0], plan.steps.at(-1)] as [RotorPlan['steps'][number], RotorPlan['steps'][number]]
  const spots = surface ? endsOf(surface.feature) : view === JOURNALS ? plan.letters.map((letter): Spot => ({ name: `Journal ${letter}`, where: `journal ${letter}`, next: 'journal' })) : undefined
  const { bare, long } = restOf(plan)
  const at = (i: number) => look.pieces[i] ?? look.pieces[0] as RotorLook['pieces'][number]
  const on = (share: number) => {
    const ring = rings[Math.round(share * (rings.length - 1))]
    const [a, b] = surface?.u ?? first.u
    return onRotor(a + (b - a) * share, [0, ring ? topOf(ring.body) : 0], height)
  }
  return {
    look, view: 0, flags: flags(plan, height), spots, low: look.page !== undefined,
    ...(view === REST && {
      close: [
        { name: 'Middle length', where: 'the top of the middle length', at: onRotor((at(bare).u[0] + at(bare).u[1]) / 2, [0, at(bare).radius[0]], height), slider: 'hub' },
        { name: 'Shoulder', where: 'the right shoulder', at: onRotor(at(long).u[1], [0, at(long).radius[0]], height), slider: 'long' },
      ],
    }),
    spot: (i) => { const ring = rings[i]; return ring && { now: onRotor(ring.u, ring.body.center, height), home: onRotor(ring.u, [0, 0], height) } },
    lens: (i): LensView | undefined => {
      const ring = rings[i]
      return ring && {
        kind: 'ring', center: [0, 0], reach: reachOf(surface ? (plan.scale * surface.largest) / 2 : first.radius), body: { at: ring.body.center, radius: ring.body.radius }, zone: ring.zone,
        caption: ring.free ? 'free to wobble' : `moves ${ring.moves.toFixed(3)}`,
      }
    },
    tie(note) {
      switch (note.about) {
        case 'zone': return surface && onRotor(surface.u[0] + (surface.u[1] - surface.u[0]) * 0.75, [0, (rings[2]?.zone?.outer ?? 0) - 0.5], height)
        case 'print': { const { path = [], print } = look.page ?? {}; const [v, z] = path.at(0) ?? [0, 0]; return above((print?.u[0] ?? 0) * 0.8, v - 6, z) }
        case 'loose': return on(1)
        case 'held': return onRotor(first.u[0] + 5, [first.radius, 0], height)
        case 'journals': return onRotor(last.u[1] - 14, [0, last.radius], height)
        case 'lengths': return onRotor((at(long).u[0] + at(long).u[1]) / 2, [0, at(long).radius[0]], height)
        default: return on(0.5)
      }
    },
  }
}

const endsOf = (feature: string): Spot[] => ['Left end', 'Middle', 'Right end'].map((name) => ({ name, where: `the ${name.toLowerCase()} of the ${feature.replaceAll('-', ' ')}`, next: 'place' }))

function releaseMoment({ timeline, time, shape, plan, needs, scrapping }: Extract<RotorScene, { mode: 'release' }>): Moment<RotorLook> {
  const pose = timeline.poseAt(time)
  const { rotor: { made, height, turn, aside, tip }, probe } = pose
  const { machine } = plan
  const moves = machine.moves({ start: pose.start, run: pose.run, fate: pose.fate, lift: 0 })
  /** The machine turns the shaft too. */
  const turns = turn + (moves.turn ?? 0)
  const sectionsOf = (feature: string): readonly Section[] => made[feature] ?? []
  const working = Math.abs(pose.machine.aside) < 1
  const shown = pose.band > 0.5
  const checked = probe.check?.feature === undefined ? undefined : shape.surfaceOf(probe.check.feature)
  const spots = spotsOf(plan)
  const [printer, printing] = [machine.prints, plan.surfaces.find((s) => s.touch === 'roller')]

  const probeAt = (): RotorLook['probe'] => {
    if (!checked || !probe.check || Math.abs(probe.aside) >= 1) return undefined
    const sections = sectionsOf(checked.feature)
    const share = Math.max(0, Math.min(1, (probe.at - checked.u[0]) / (checked.u[1] - checked.u[0])))
    const zero = zeroOf(probe.check.over, sections, share, turn)
    return probeOn(shape, checked, probe.at, topOf(shape.ring(checked, sections, share, turn)), { raised: probe.raised, aside: probe.aside, zero, allowed: probe.check.allowed })
  }

  const bodyOf = (i: number) => { const spot = spots[i]; return spot && { spot, ...shape.ring(spot.surface, sectionsOf(spot.surface.feature), spot.share, turns), u: shape.along(spot.surface, spot.share) } }
  return {
    look: {
      pieces: shape.pieces(made), turn, height, aside, tip, stand: pose.stand, crate: pose.crate, mark: pose.mark, probe: probeAt(), wide: pose.wide, view: pose.view, cut: pose.cut, zones: [], ends: [],
      machine: working ? {
        aside: pose.machine.aside, start: pose.start, run: pose.run, fate: pose.fate,
        lips: Object.fromEntries(plan.surfaces.filter((s) => s.touch === 'lip').map((s) => [s.feature, shape.against(s, sectionsOf(s.feature)).edge])),
      } : undefined,
      page: working && printer ? { path: printer.path, fed: moves.fed ?? 0, aside: pose.machine.aside, print: { sections: sectionsOf(printing?.feature ?? ''), limit: printing?.limit ?? 0, u: printing?.u ?? [0, 1] } } : undefined,
      bands: pose.cut && shown ? plan.surfaces.map((s) => ({ u: shape.span(s), above: s.touch === 'roller', ...shape.against(s, sectionsOf(s.feature)) })) : [],
      short: pose.cut && pose.clash > 0.05 ? needs.filter((n) => n.margin < -1e-6).flatMap((n) => { const s = shape.surfaceOf(n.feature); return shape.short(s, sectionsOf(n.feature), turns, true) }) : [],
    },
    view: pose.view, low: printer !== undefined && working,
    ...(pose.stand.aside === 0 && !working && aside === 0 && height < STAND + 0.01 && { flags: flags(plan, height) }),
    spot: (i) => { const body = bodyOf(i); return body && Math.abs(aside) < 1 ? { now: onRotor(body.u, body.center, height), home: onRotor(body.u, [0, 0], height) } : undefined },
    lens(i): LensView | undefined {
      const body = bodyOf(i)
      if (!body) return undefined
      const { surface, share } = body.spot
      const sections = sectionsOf(surface.feature)
      const own = sectionAt(sections, share)
      const { inner, edge, high } = shape.against(surface, sections)
      const missing = high - surface.limit - extremes([own]).low
      const moves = 2 * Math.hypot(...own.offset)
      const lower = high - extremes([own]).low
      // The judge has the last word. This only says at which ring it goes wrong.
      const bad = pose.clash > 0.5 && fateOf(needs.filter((n) => n.feature === surface.feature), machine) !== 'works' && missing > 1e-6
      return {
        kind: 'ring', center: [0, 0], reach: reachOf((plan.scale * surface.largest) / 2), body: { at: body.center, radius: body.radius }, short: bad, bad,
        ...(shown && { zone: { inner, outer: edge, center: [0, 0] } }),
        caption: bad ? `${missing.toFixed(3)} too far away` : scrapping ? 'would run, but scrapped'
          // A ring on the axis does not move, but the surface can still be thinner there than elsewhere.
          : moves < 5e-4 && lower > 5e-4 ? `${lower.toFixed(3)} lower` : `moves ${moves.toFixed(3)}`,
      }
    },
    tie: () => undefined,
  }
}
