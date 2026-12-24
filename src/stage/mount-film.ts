import type { Axis, CylinderState, ReleaseStep, Vec2, WorstRow } from '../engine'
import type { Fate, Kit } from '../parts/machines/kit'
import { contact, drawnTurn, holeAt, type Line, type Made, madeFor, type MountShape, MOUNT, pinStops, pinThrough, type Turn } from './mount-shape'
import type { Point3 } from './stage'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** Which of its three supports a datum is for: the fixture's base, the stop along the long side, or the one at the end. */
export type MountSeat = 'face' | 'long' | 'end'
export const AXIS_OF: Readonly<Record<MountSeat, Axis>> = { face: 'z', long: 'y', end: 'x' }

/** One bracket on the bench: how it is turned, how far it still is from its three supports along x, y and z, and how high the one under it is. */
export type Lying = { made: Made; turn: Turn; away: Point3; foot: number; aside: number; /** Whether it is pushed against the side behind, and not against its long side. */ far?: boolean }

export type MountPose = {
  /** The bracket that is measured first, and that then goes on the rib in the middle. The others only come in for the wing. */
  brackets: readonly Lying[]
  /** The same one: what the engine made, and how far it is above and beside its place. */
  part: { state: CylinderState; lift: number; aside: number }
  /** Which of the fixture's three supports are there. */
  stops: Readonly<Record<MountSeat, boolean>>
  /** Whether there is one behind it, for a part that is measured from that side. */
  behind?: boolean
  fixture: { aside: number }
  /** One rib with its ledge and its spar in place of the fixture, for a bracket by itself. `pin` is how large the pin in it is drawn. */
  stub?: { pin: number } | undefined
  machine: { aside: number }
  crate: { aside: number }
  start: number
  run: number
  fate: Fate
  line: Line
  /** Whether the zone is shown around the axis in it. */
  zone: boolean
  /** How strongly it is shown where a bracket touches its supports, and where there is metal in the way of the pin. */
  touch: number
  clash: number
  /** The largest pin that goes through all three, as drawn. */
  check: number
  largest: { at: Vec2; radius: number } | undefined
  /** From the fixture alone, 0, to the whole wing, 1. */
  wide: number
  cut: boolean
  view: number
  left: number
}

export type MountScript = {
  steps: readonly ReleaseStep[]
  shape: MountShape
  worst: WorstRow
  seats: Readonly<Record<string, MountSeat>>
  machine: Kit
}

const FLOAT = 26
const TRACKS = {
  x: 0, y: 0, z: FLOAT, u: 0, v: 0, w: 0, foot: MOUNT.base as number, aside: 0, others: -1, fixture: 0, machine: 1, crate: -1,
  start: 0, run: 0, zone: 0, touch: 0, clash: 0, check: 0, wide: 0, view: 0,
}
/** How far the bracket starts from its stops, and how far it is turned then. */
const BACK: Point3 = [16, 12, FLOAT]
const LOOSE: Turn = [0.03, -0.035, -0.07]

/** Turns the engine's release steps for a row of brackets into poses. */
export function makeMountFilm({ steps, shape, worst, seats, machine }: MountScript): Timeline<MountPose> {
  const { pin, margin, brackets: [outer, inner] } = worst
  const feet = [...machine.feet ?? []]
  const [low = 0, middle = 0, high = 0] = feet
  const [between, ends] = [madeFor(shape, inner), madeFor(shape, outer)]
  const scrap = steps.find((s) => s.kind === 'scrap')
  const [good] = scrap?.kind === 'scrap' && scrap.state.kind === 'cylinders' ? scrap.state.cylinders : []
  const spare = good && madeFor(shape, { state: good, skew: { long: 0, end: 0, turn: 0 }, ends: good.ends })

  const order = steps.flatMap((s) => { const seat = s.kind === 'seat' ? seats[s.datum] : undefined; return seat ? [seat] : [] })
  const every = [...order, ...(['face', 'long', 'end'] as const).filter((s) => !order.includes(s))]
  const measured = drawnTurn(shape, inner.skew, every.map((s) => AXIS_OF[s]))

  // Everything about the pin is worked out from the holes as they are drawn, so that what touches in the picture is what touches.
  const holes = (made: Made) => [1, 0].map((u): Vec2 => { const [x, y] = holeAt(shape, made, [0, 0, 0], contact(shape, made.skew, [0, 0, 0]), u); const [cx, cy] = shape.centers[0] ?? [0, 0]; return [x - cx, y - cy] }) as [Vec2, Vec2]
  const all = [holes(ends), holes(between)] as const
  const radius = Math.min(ends.hole.radius, between.hole.radius)
  const fits = margin > -1e-6
  const largest = pinThrough(all, radius)
  const line = fits ? { at: largest.at, through: 3, deep: 0 } : pinStops(all, radius, pin / 2)

  const { go, steady, jump, at: valueAt } = makeTracks(TRACKS)
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let swapAt = Infinity
  /** Which turns are still open. Each is decided by the first of two supports that the bracket is pushed against. */
  const open = new Map<'u' | 'v' | 'w', readonly MountSeat[]>([['u', ['face', 'long']], ['v', ['face', 'end']], ['w', ['long', 'end']]])
  ;(['u', 'v', 'w'] as const).forEach((k, i) => { go(k, 0, 0.5, LOOSE[i] ?? 0) })
  go('x', 0, 0.5, BACK[0])
  go('y', 0, 0.5, BACK[1])
  let t = 0.4

  for (const step of steps) {
    switch (step.kind) {
      case 'seat': {
        const seat = seats[step.datum]
        if (!seat) throw new Error(`Nothing on this stage is datum ${step.datum}`)
        for (const [k, by] of open) {
          if (!by.includes(seat)) continue
          go(k, t + 0.3, 0.9, measured[k === 'u' ? 0 : k === 'v' ? 1 : 2])
          open.delete(k)
        }
        go(AXIS_OF[seat], t + 0.3, 0.9, 0)
        go('touch', t + 1.15, 0.25, 1)
        go('touch', t + 1.9, 0.3, 0)
        counts.push([t + 1.2, step.left])
        t += 2.3
        break
      }
      case 'mount':
        // Inspection passes it first, so this one is as good as any other.
        go('zone', t, 0.1, 1)
        go('zone', t + 1.7, 0.1, 0)
        t += 1.8
        go('z', t, 0.6, 32)
        for (const k of ['u', 'v', 'w'] as const) go(k, t + 0.3, 0.8, 0)
        go('x', t + 0.4, 1, 92)
        go('y', t + 0.4, 1, 10)
        go('foot', t + 0.4, 1, middle)
        go('fixture', t + 0.4, 1, -1)
        go('wide', t + 0.4, 1.3, 1)
        go('machine', t + 0.9, 1.1, 0)
        go('others', t + 1.2, 1, 0)
        t += 2.4
        go('z', t, 0.5, 0)
        go('y', t + 0.6, 0.4, 0)
        go('x', t + 1.1, 0.8, 0)
        t += 2.3
        break
      case 'line-up':
        steady('start', t, 2.6, 1)
        if (fits) t += 2.8
        else {
          go('clash', t + 2.4, 0.3, 1)
          steady('run', t + 2.6, 2.1, 1)
          t += 4.9
        }
        break
      case 'work':
        steady('run', t, 3.4, 1)
        t += 3.6
        break
      case 'line-section':
        cuts.push([t + 0.05, true])
        go('view', t + 0.05, 1.1, 1)
        go('check', t + 1.1, 0.4, 1)
        t += 3
        break
      case 'scrap':
        cuts.push([t, false])
        go('check', t, 0.3, 0)
        go('view', t, 0.8, 0)
        go('machine', t + 0.6, 0.9, 1)
        go('others', t + 0.6, 0.9, -1)
        go('aside', t + 0.6, 0.9, 1)
        go('wide', t + 0.8, 0.9, 0)
        swapAt = t + 1.6
        jump('aside', swapAt, -1)
        jump('foot', swapAt, MOUNT.crate)
        go('crate', swapAt, 0.9, 0)
        go('aside', swapAt + 0.2, 0.9, 0)
        jump('z', swapAt, 60)
        go('z', swapAt + 1.3, 0.7, 0)
        t += 4.2
        break
      default:
        throw new Error(`A row of brackets has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  const has = (seat: MountSeat) => order.includes(seat)
  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => valueAt(track, time)
      const scrapping = time >= swapAt
      const [turn, away]: [Turn, Point3] = [[at('u'), at('v'), at('w')], [at('x'), at('y'), at('z')]]
      const [own, state] = scrapping && spare && good ? [spare, good] : [between, inner.state]
      const others = at('others')
      return {
        brackets: [
          { made: own, turn, away, foot: at('foot'), aside: at('aside') },
          ...[high, low].map((foot): Lying => ({ made: ends, turn, away, foot, aside: others })),
        ],
        part: { state, lift: away[2], aside: at('aside') },
        stops: { face: has('face'), long: has('long'), end: has('end') },
        fixture: { aside: at('fixture') }, machine: { aside: at('machine') }, crate: { aside: at('crate') },
        start: at('start'), run: at('run'), fate: fits ? 'works' : 'tight', line,
        zone: at('zone') > 0.5, touch: at('touch'), clash: at('clash'), check: at('check'), largest, wide: at('wide'),
        cut: latest(cuts, time), view: at('view'), left: latest(counts, time),
      }
    },
  }
}
