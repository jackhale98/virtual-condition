import { type CylinderState, type Lowered, movedOver, type ReleaseStep, threadAxis, type Vec2, wayDown, type WorstLowering } from '../engine'
import type { Fate, Kit } from '../parts/machines/kit'
import type { ShownCylinder } from './exaggerate'
import type { LowerShape, Slid } from './lower-shape'
import type { ShownAxis } from './screw-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** `aside` is how far a thing has slid off to the right, or to the left when negative. 1 is out of sight. */
export type LowerPose = {
  /** The flange of the vessel, with the studs that stand in it. */
  vessel: { studs: readonly ShownAxis[]; lift: number; aside: number; tip: number }
  /** How far the studs are from home: 1 is above everything, and 0 all the way in. */
  studs: number
  /** `lift` is how high the head is above its seat, as drawn. It moves over while it comes down. */
  head: Slid & { holes: readonly ShownCylinder[]; lift: number; aside: number }
  /** How far the nuts have come down, from 0 for not there to 1. */
  nuts: number
  machine: { aside: number }
  crate: { aside: number }
  /** How clearly the zones are drawn, and how strongly whatever overlaps is shown. From 0 to 1. */
  check: number
  clash: number
  /** What the machine does before it runs, and while it does. */
  start: number
  run: number
  fate: Fate
  cut: boolean
  /** From the usual view, 0, to looking straight at the cut, 1. */
  view: number
  /** From as much of the bench as the machine takes, 0, to as much as the crate does, 1. */
  wide: number
}

/** `lowered` is what the judge knows about the two parts, with the lip. */
export type LowerScript = { steps: readonly ReleaseStep[]; shape: LowerShape; worst: WorstLowering; lowered: Lowered; machine: Kit }

const TRACKS = { studs: 1, head: 1, lift: 0, vessel: 0, up: 0, tip: 0, machine: 0, crate: -1, nuts: 0, start: 0, run: 0, check: 0, clash: 0, view: 0, wide: 0 }
/** How high above the bore the lip is once the head is over the studs, in mm. */
const CLEAR = 10

/** How this head moves over on its way down, by how high it is as drawn, and where it stops if it does. */
export function pathOf(lowered: Lowered, studs: readonly CylinderState[], holes: readonly CylinderState[], shape: LowerShape): { stops: number | undefined; at: (lift: number) => Slid } {
  const { stands, lip } = lowered
  const { stops } = wayDown(lowered, studs, holes)
  const high = lip?.high ?? 0
  const stuck = stops !== undefined && stops >= high - 1e-6
  // It has to be over the bore before its lip is in that, so it goes there on the last bit above it.
  const above = Array.from({ length: 25 }, (_, i) => stands - (i * (stands - high - CLEAR)) / 24)
  const known = [...above.map((h) => [h, movedOver(lowered, studs, holes, h, true)] as const), ...(lip ? [[high, movedOver(lowered, studs, holes, high, stuck)] as const, [0, movedOver(lowered, studs, holes, 0)] as const] : [])]
    .map(([height, by]) => ({ lift: shape.height(height), ...shape.moved(by) }))
  return {
    stops,
    at(lift) {
      const next = known.findIndex((k) => k.lift <= lift)
      const [low, up] = [known[next < 0 ? known.length - 1 : next], known[Math.max(0, next < 0 ? known.length - 1 : next - 1)]]
      if (!low || !up) return { slid: [0, 0], turn: 0 }
      const u = up.lift === low.lift ? 0 : Math.max(0, Math.min(1, (lift - low.lift) / (up.lift - low.lift)))
      const mix = (a: number, b: number) => a + (b - a) * u
      return { slid: [mix(low.slid[0], up.slid[0]), mix(low.slid[1], up.slid[1])], turn: mix(low.turn, up.turn) }
    },
  }
}

/** Turns the engine's release steps for a head and its studs into poses, in the order in which it is put together. */
export function makeLowerFilm({ steps, shape, worst, lowered, machine }: LowerScript): Timeline<LowerPose> {
  const { stands, lip, depth } = lowered
  const { waits } = machine.holds
  const { go, steady, jump, at: valueAt } = makeTracks({ ...TRACKS, lift: waits })
  const tips = shape.height(stands)
  const rim = shape.height(lip?.high ?? 0)
  const failed = steps.find((s) => (s.kind === 'lower' || s.kind === 'seat-in') && s.margin < -1e-6)
  const fate: Fate = failed?.kind === 'lower' ? 'tight' : failed ? 'stuck' : 'works'

  const path = pathOf(lowered, worst.studs, worst.holes, shape)
  const made = { studs: worst.threads.map((s, i) => shape.axis(i, s)), path }
  const scrap = steps.find((s) => s.kind === 'scrap')
  const good = scrap?.kind === 'scrap' && scrap.state.kind === 'cylinders' ? scrap.state.cylinders : undefined
  const second = good && {
    studs: good.map((s, i) => shape.axis(i, s)),
    path: pathOf(lowered, good.map((s): CylinderState => ({ size: s.size, ends: [threadAxis(s, depth, stands), threadAxis(s, depth, 0)] })), worst.holes, shape),
  }
  const holes = worst.holes.map((s, i) => shape.hole(i, s))
  const stops: Stop[] = []
  const cuts: [number, boolean][] = [[0, false]]
  let swapAt = Infinity
  let t = 0.2

  /** It comes to rest on something that it should have gone past. */
  const knock = (from: number, seconds: number, at: number) => {
    go('lift', from, seconds, at)
    go('lift', from + seconds, 0.14, at + 2.5)
    go('lift', from + seconds + 0.14, 0.14, at)
    steady('run', from + seconds - 0.03, 1.3, 1)
    go('clash', from + seconds + 0.2, 0.4, 1)
  }
  const stopped = shape.height(path.stops ?? worst.at)

  for (const step of steps) {
    switch (step.kind) {
      case 'studs':
        steady('studs', t, 1.9, 0)
        t += 2.2
        break
      case 'lower':
        go('head', t, 1.1, 0)
        if (step.margin < -1e-6) {
          knock(t + 1.3, 0.5, stopped)
          t += 3.4
          break
        }
        // It waits a moment where the tips of the studs go in, because that is where it is tightest.
        go('lift', t + 1.3, 0.6, tips)
        go('lift', t + 2.7, 1.5, rim + shape.height(CLEAR))
        t += 4.3
        break
      case 'seat-in':
        if (step.margin < -1e-6) {
          knock(t + 0.1, 0.4, stopped)
          t += 2.3
          break
        }
        go('lift', t + 0.1, 0.9, 0)
        t += 1.5
        break
      case 'work':
        go('start', t, 2.6, 1)
        go('nuts', t + 0.7, 1.2, 1)
        steady('run', t + 2.6, 5.6, 1)
        t += 8.6
        break
      case 'section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        go('check', t + 0.6, 0.4, 1)
        t += 2.4
        break
      case 'scrap':
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('check', t, 0.4, 0)
        go('start', t + 0.4, 1.4, 0)
        go('nuts', t + 0.4, 0.9, 0)
        go('lift', t + 1.9, 0.8, waits)
        go('vessel', t + 2.6, 0.8, 1)
        go('machine', t + 2.6, 0.8, 1)
        swapAt = t + 3.4
        jump('vessel', swapAt, -1)
        jump('machine', swapAt, -1)
        go('vessel', swapAt, 0.9, 0)
        go('machine', swapAt, 0.9, 0)
        // Every head goes over these studs as well.
        go('lift', t + 4.4, 1.3, 0)
        go('lift', t + 6.5, 0.9, waits)
        go('machine', t + 7.3, 0.8, 1)
        go('up', t + 7.3, 0.7, 44)
        go('wide', t + 7.3, 0.9, 1)
        go('crate', t + 7.9, 0.9, 0)
        go('up', t + 8.9, 0.6, -6)
        go('tip', t + 8.9, 0.6, 1)
        t += 10.1
        break
      default:
        throw new Error(`A head that is lowered over studs has no "${step.kind}"`)
    }
    stops.push({ at: t, label: step.kind === 'work' ? 'Bring it up' : labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => valueAt(track, time)
      const now = time >= swapAt && second ? second : made
      const lift = at('lift')
      return {
        vessel: { studs: now.studs, lift: at('up'), aside: at('vessel'), tip: at('tip') },
        studs: at('studs'),
        head: { holes, lift, aside: at('head'), ...now.path.at(lift) },
        nuts: at('nuts'), machine: { aside: at('machine') }, crate: { aside: at('crate') },
        check: at('check'), clash: time >= swapAt ? 0 : at('clash'),
        start: at('start'), run: at('run'), fate, cut: latest(cuts, time), view: at('view'), wide: at('wide'),
      }
    },
  }
}

/** Which way to cut it open, through its middle and one of its studs, on the stage. The first stud is to the right. */
export function cutThrough({ homes }: LowerShape, contacts: WorstLowering['contacts']): { index: number; direction: Vec2 } {
  const flat = [0, homes.length / 2]
  const index = contacts.find((c) => flat.includes(c.index))?.index ?? contacts[0]?.index ?? 0
  const [x, y] = homes[index] ?? [1, 0]
  const long = Math.hypot(x, y) || 1
  return { index, direction: [x / long, y / long] }
}
