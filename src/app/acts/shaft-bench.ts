import type { Section, Vec2 } from '../../engine'
import type { ShaftMade } from '../../stage/shaft-example'
import type { ShaftPose } from '../../stage/shaft-film'
import { onShaft, type ShaftLook, ShaftScenery } from '../../stage/shaft-scenery'
import { extremes, type Ring, sectionAt, type ShaftShape, topOf } from '../../stage/shaft-shape'
import type { Director, Moment } from './director'
import { needleAt } from '../../stage/needle'
import { readShaftLive, ringOf, type ShaftView } from './shaft-live'
import type { ShaftScene, ShaftScenePlan } from './types'

/** Where the lens can look, as shares of the way along the surface. */
const SPOTS = [0, 0.5, 1]
const STATIONS = Array.from({ length: 9 }, (_, i) => i / 8)
const STILL: readonly [Vec2, Vec2] = [[0, 0], [0, 0]]
/** Half the width of the ring a seal runs on, as drawn. */
const LIP = 4
/** How far around the axis the lens sees. Enough for the whole ring. */
const REACH = 23

export const shaftDirector: Director<ShaftScene, ShaftLook> = {
  scenery: (plan) => new ShaftScenery(plan),
  spots: () => ['Left end', 'Middle', 'Right end'].map((name) => ({ name, where: `the ${name.toLowerCase()} of the surface`, next: 'place' })),
  moment: (scene, phase) => (scene.mode === 'live' ? liveMoment(scene, phase) : releaseMoment(scene)),
}

/** Letters at the outer ends of the two journals. */
const flags = ({ letters, ends, journal }: ShaftScenePlan, lift: number): Moment<ShaftLook>['flags'] =>
  letters.map((letter, i) => ({ letter, at: onShaft(i ? ends[3] - 4 : ends[0] + 4, [0, journal / 2 + 0.5], lift) }))

function liveMoment({ part, feature, made, view, shape, plan }: Extract<ShaftScene, { mode: 'live' }>, phase: number): Moment<ShaftLook> {
  // The act that made this scene filled in every value.
  const { look, rings, example: { hold } } = readShaftLive(part, feature, made as ShaftMade, view as ShaftView, shape, phase)
  const own = view === 'surface'
  const place = (i: number): number => (view === 'journals' && i !== 1 ? (i ? plan.ends[3] - 7 : plan.ends[0] + 7) : shape.along(SPOTS[i] ?? 0.5))
  const onTop = (share: number) => {
    const ring = rings[share < 0.34 ? 0 : share > 0.66 ? 2 : 1]
    return onShaft(shape.along(share), [0, ring ? topOf(ring.body) : 0], look.lift)
  }
  return {
    look, view: 0, flags: flags(plan, look.lift),
    ...(view === 'lengths' && {
      close: [
        { name: 'Right shoulder', where: 'the right shoulder', at: onShaft(plan.ends[2], [0, plan.reference / 2], look.lift), slider: 'long' },
        { name: 'Left end', where: 'the left end of the shaft', at: onShaft(plan.ends[0], [0, plan.journal / 2], look.lift), slider: 'ends' },
      ],
    }),
    spot: (i) => {
      const ring = rings[i]
      return ring && { now: onShaft(place(i), ring.body.center, look.lift), home: onShaft(place(i), [0, 0], look.lift) }
    },
    lens: (i) => {
      const ring = rings[i]
      if (!ring) return undefined
      const free = own && (!ring.zone || hold.free.length > 0)
      const still = view === 'lengths' || (view === 'journals' && i === 1)
      return {
        kind: 'ring', center: [0, 0], reach: REACH, body: { at: ring.body.center, radius: ring.body.radius }, zone: ring.zone,
        caption: still ? 'as drawn' : free ? 'free to wobble' : `moves ${ring.moves.toFixed(3)}`,
      }
    },
    tie(note) {
      switch (note.about) {
        case 'zone': return onShaft(shape.along(0.25), [0, (rings[0]?.zone?.outer ?? 0) - 0.5], look.lift)
        case 'loose': return onTop(0.1)
        case 'held': return onShaft(plan.ends[3] - 7, [plan.journal / 2 + 4, -4])
        case 'journals': return onShaft(plan.ends[0] + 5, [0, plan.journal / 2], look.lift)
        case 'lengths': return onTop(0.9)
        default: return onTop(0.4)
      }
    },
  }
}

/** Everything about how far the surface may be from what it runs against, as drawn. */
function against(shape: ShaftShape, sections: readonly Section[], over: 'any-one-section' | 'whole-surface', limit: number) {
  const { high } = extremes(over === 'whole-surface' ? sections : [sectionAt(sections, 0.5)])
  return { edge: shape.reach(high), inner: shape.reach(high - limit), high }
}

function releaseMoment({ timeline, time, worst, shape, plan, scrapping }: Extract<ShaftScene, { mode: 'release' }>): Moment<ShaftLook> {
  const pose: ShaftPose = timeline.poseAt(time)
  const { shaft: { sections, lift, turn, aside, tip }, probe, touch } = pose
  const { over, limit } = worst
  const ringed = over === 'any-one-section'
  const { edge, inner, high } = against(shape, sections, over, limit)
  const ring = (share: number) => ringOf(shape, sections, share, STILL, turn)

  // Along the blade, or on either side of the lip.
  const middle = shape.along(0.5)
  const spans = ringed ? [[middle - LIP, middle + LIP] as const] : STATIONS.slice(1).map((s, i) => [shape.along(STATIONS[i] ?? 0), shape.along(s)] as const)
  const share = (u: number) => (u - shape.along(0)) / (shape.along(1) - shape.along(0))
  const zone = (u: number): Ring => ({ u, inner, outer: edge, center: [0, 0] })
  const rings = ringed ? [zone(middle - LIP), zone(middle + LIP)] : [0, 0.25, 0.5, 0.75, 1].map((s) => zone(shape.along(s)))
  const short: ShaftLook['short'][number][] = pose.clash < 0.05 ? [] : spans.flatMap((u) => (pose.cut ? [1, -1] : [1]).flatMap((way) => {
    const reach = u.map((x) => { const { radius, center: [s, z] } = ring(share(x)); return topOf({ radius, center: [s, way * z] }) }) as [number, number]
    if (reach.every((r) => r >= inner - 1e-6 * shape.factor)) return []
    const floor = reach.map((r) => way * Math.min(r, inner)) as [number, number]
    return [{ u, from: floor, to: [way * inner, way * inner] as const }]
  }))

  const { check } = probe
  // The point runs from one end of the surface to the other, with only its own width to spare.
  const stand = 0.015 + 0.97 * probe.at
  const zero = check && extremes(check.over === 'whole-surface' ? sections : [sectionAt(sections, stand)]).low
  // Off the surface the point hangs a little below the lowest place it will meet. On it, the surface pushes it up.
  const all = extremes(sections)
  const rest = shape.reach(all.low) - 1
  const up = probe.raised * (shape.reach(all.high) - rest + 5)
  const tipAt = Math.max(topOf(ring(stand)), rest + up)
  const seated = lift < 0.01 && aside === 0

  return {
    look: {
      pieces: [...shape.surface(sections), ...shape.journals()], turn, lift, aside, tip, base: pose.base, crate: pose.crate, mark: pose.mark, cut: pose.cut, ends: [], short,
      probe: Math.abs(probe.aside) < 1 && check && zero !== undefined
        ? { u: shape.along(stand), tip: tipAt, lift: up, aside: probe.aside, needle: needleAt((tipAt - up - shape.reach(zero)) / shape.factor, check.allowed), allowed: true } : undefined,
      touch: Math.abs(touch.aside) < 1 ? { edge, raised: touch.raised, aside: touch.aside } : undefined,
      zones: pose.band > 0.5 ? [{ rings, joined: true }] : [],
    },
    view: pose.view,
    ...(pose.base.aside < 0.02 && pose.view < 0.02 && seated && { flags: flags(plan, 0) }),
    spot: (i) => {
      const u = shape.along(SPOTS[i] ?? 0.5)
      return { now: onShaft(u, ring(SPOTS[i] ?? 0.5).center, lift), home: onShaft(u, [0, 0], lift) }
    },
    lens(i) {
      const at = SPOTS[i] ?? 0.5
      const body = ring(at)
      const own = sectionAt(sections, at)
      const shown = pose.band > 0.5
      const missing = high - limit - extremes([own]).low
      // The judge has the last word. This only says at which ring it goes wrong.
      const bad = pose.clash > 0.5 && missing > 1e-6
      return {
        kind: 'ring', center: [0, 0], reach: REACH, body: { at: body.center, radius: body.radius }, ...(shown && { zone: zone(0) }), short: bad,
        caption: bad ? `${missing.toFixed(3)} too far away` : scrapping ? 'runs true, but scrapped' : `moves ${(2 * Math.hypot(...own.offset)).toFixed(3)}`, bad,
      }
    },
    tie: () => undefined,
  }
}
