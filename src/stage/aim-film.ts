import type { CylinderState, ReleaseStep, Vec2 } from '../engine'
import type { Fate, Kit } from '../parts/machines/kit'
import type { BuiltPose, BuiltSeat } from './built-film'
import { BUILT_HEIGHTS, type BuiltShape } from './built-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

export type AimPose = {
  /** The part against its stops, as every part made from pieces starts. */
  built: BuiltPose
  /** The same part: what the engine made, and how far it is above and beside its place. */
  part: { state: CylinderState; lift: number; aside: number }
  machine: { aside: number }
  /** How far the light is above its place in the bore. It is not there at all when that is 1. */
  source: number
  /** How far up the beam has got, from 0 to 1. */
  beam: number
  start: number
  run: number
  fate: Fate
  clash: number
  /** How far off it lands is written in, once it is cut open. */
  check: number
  /** From the fixture alone, 0, to the whole machine, 1. */
  wide: number
  cut: boolean
  view: number
  left: number
}

export type AimScript = {
  steps: readonly ReleaseStep[]
  shape: BuiltShape
  state: CylinderState
  margin: number
  seats: Readonly<Record<string, BuiltSeat>>
  machine: Kit
}

const [AWAY, SWUNG, RAISED] = [15, 0.09, 34]
const TRACKS = {
  lift: BUILT_HEIGHTS.float as number, slideX: 0, slideY: 0, swing: 0, aside: 0, tip: 0, fixture: 0, machine: 1, crate: -1, foot: 0,
  markFace: 0, markLong: 0, markEnd: 0, zone: 0, source: 1, beam: 0, run: 0, clash: 0, check: 0, wide: 0, view: 0,
}

/** Turns the engine's release steps for a part with a beam along its bore into poses. */
export function makeAimFilm({ steps, shape, state, margin, seats, machine }: AimScript): Timeline<AimPose> {
  const { base, float, crate } = BUILT_HEIGHTS
  const { foot } = machine.holds
  const fits = margin > -1e-6
  const holesOf = (made: CylinderState) => shape.body.bores.map((_, i) => shape.hole(i, made))
  const made = holesOf(state)
  const scrap = steps.find((s) => s.kind === 'scrap')
  const [good] = scrap?.kind === 'scrap' && scrap.state.kind === 'cylinders' ? scrap.state.cylinders : []
  const spare = good && { state: good, holes: holesOf(good) }

  const { go, steady, jump, at: valueAt } = makeTracks(TRACKS)
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  const order = steps.flatMap((s) => (s.kind === 'seat' ? [seats[s.datum]] : []))
  let swapAt = Infinity
  go('slideX', 0, 0.5, AWAY)
  go('slideY', 0, 0.5, -AWAY)
  go('swing', 0, 0.5, SWUNG)
  let t = 0.3

  for (const step of steps) {
    switch (step.kind) {
      case 'seat': {
        const seat = seats[step.datum]
        if (!seat || seat === 'axis') throw new Error(`Nothing on this stage is datum ${step.datum}`)
        if (seat === 'face') go('lift', t + 0.3, 0.9, base)
        else {
          go('swing', t + 0.3, 0.9, 0)
          go(seat === 'long' ? 'slideX' : 'slideY', t + 0.3, 0.9, 0)
        }
        const mark = ({ face: 'markFace', long: 'markLong', end: 'markEnd' } as const)[seat]
        go(mark, t + 1.15, 0.25, 1)
        go(mark, t + 1.7, 0.3, 0)
        counts.push([t + 1.2, step.left])
        t += 2
        break
      }
      case 'mount':
        // Inspection passes it first: the axis is inside the player's own zone.
        go('zone', t, 0.1, 1)
        go('zone', t + 1.5, 0.1, 0)
        go('lift', t + 1.6, 0.6, foot + RAISED)
        go('fixture', t + 2, 1, -1)
        go('machine', t + 2.2, 1.1, 0)
        go('wide', t + 2, 1.3, 1)
        go('lift', t + 3.3, 0.7, foot)
        t += 4.2
        break
      case 'aim':
        go('source', t, 1.1, 0)
        go('beam', t + 1.3, 0.7, 1)
        t += 3
        break
      case 'work':
        go('view', t, 0.9, 1)
        steady('run', t + 1, fits ? 5 : 4, 1)
        if (!fits) go('clash', t + 1 + 4 * 0.42, 0.2, 1)
        t += fits ? 6.2 : 5.2
        break
      case 'aim-section':
        cuts.push([t, true])
        go('check', t + 0.4, 0.4, 1)
        t += 3
        break
      case 'scrap':
        cuts.push([t, false])
        go('check', t, 0.3, 0)
        go('beam', t, 0.3, 0)
        go('view', t, 0.8, 0)
        go('source', t + 0.4, 0.7, 1)
        go('machine', t + 1, 0.9, 1)
        go('aside', t + 1, 0.9, 1)
        go('wide', t + 1.2, 0.9, 0)
        swapAt = t + 2
        jump('aside', swapAt, -1)
        jump('lift', swapAt, float + 14)
        go('crate', swapAt, 0.9, 0)
        go('aside', swapAt + 0.1, 0.9, 0)
        go('lift', swapAt + 1.3, 0.7, crate)
        go('tip', swapAt + 1.3, 0.6, 1)
        t += 4.4
        break
      default:
        throw new Error(`A part with a beam has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => valueAt(track, time)
      const scrapping = time >= swapAt && spare !== undefined
      const [lift, aside, view, left, cut] = [at('lift'), at('aside'), at('view'), latest(counts, time), latest(cuts, time)]
      return {
        built: {
          part: { holes: scrapping ? spare.holes : made, lift, slide: [at('slideX'), at('slideY')], swing: at('swing'), aside, tip: at('tip') },
          pin: 0, stops: { long: order.includes('long') ? 0 : undefined, end: order.includes('end') ? 0 : undefined },
          fixture: { aside: at('fixture') }, crate: { aside: at('crate') }, marks: { face: at('markFace'), long: at('markLong'), end: at('markEnd'), axis: 0 },
          zone: at('zone') > 0.5, gears: { drop: 0, turn: [0, 0], egg: 0 }, clash: 0, strip: 0, outside: 0, cut, view, left,
        },
        part: { state: scrapping ? spare.state : state, lift: lift - foot, aside },
        machine: { aside: at('machine') }, source: at('source'), beam: at('beam'),
        start: 1, run: at('run'), fate: fits ? 'works' : 'tight', clash: at('clash'), check: at('check'), wide: at('wide'), cut, view, left,
      }
    },
  }
}

/** Where the beam starts, where the picture is broken off, and where it ends. In mm on the stage, from the axis of a perfect bore. */
export type BeamPath = { lower: readonly [Point, Point]; upper: readonly [Point, Point]; /** Whether it gets as far up as the mark. */ arrives: boolean }
export type Point = readonly [number, number, number]

/**
 * Below the break the beam goes on along the bore, which leans as it is drawn. Above it, it runs from there to where it
 * lands, which is drawn at a size of its own, or until it runs into a wall. `miss` is as drawn, across the view and away.
 */
export function beamPath({ beam, holds: { foot } }: Kit, axis: (height: number) => Vec2, miss: Vec2): BeamPath {
  if (!beam) throw new Error('This machine has no beam')
  const { source, broken: [below, above], mark, inside } = beam
  const at = (z: number): Point => [...axis(z - foot), z]
  const from = at(above)
  const to: Point = [miss[0], miss[1], mark]
  const share = (k: 0 | 1, [low, high]: Vec2) => { const by = to[k] - from[k]; return Math.abs(by) < 1e-9 ? 1 : Math.max(0, ((by > 0 ? high : low) - from[k]) / by) }
  const reach = Math.min(1, share(0, inside.u), share(1, inside.v))
  const end = [0, 1, 2].map((k) => (from[k] ?? 0) + ((to[k] ?? 0) - (from[k] ?? 0)) * reach) as [number, number, number]
  return { lower: [at(source.to), at(below)], upper: [from, end], arrives: reach === 1 }
}
