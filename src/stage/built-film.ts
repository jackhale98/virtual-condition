import type { CylinderState, ReleaseStep, Vec2 } from '../engine'
import { along, BUILT_HEIGHTS, type BuiltShape } from './built-shape'
import type { ShownCylinder } from './exaggerate'
import { GEARS_AWAY } from './machines/gear-pair'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** What a datum on this part is: the seating face, one of the two sides on a stop, or the axis of a bore. */
export type BuiltSeat = 'face' | 'long' | 'end' | 'axis'

export type BuiltPose = {
  /** `slide` is how far the part is from where a perfect one would be, and `swing` how far it is turned about the bore that is a datum. */
  part: { holes: readonly ShownCylinder[]; lift: number; slide: Vec2; swing: number; aside: number; tip: number }
  /** An expanding pin that comes up through the base into the bore that is a datum, from 0 for down to 1. */
  pin: number
  /** How far each stop is from its place, in mm. One that the frame does not name is not there. */
  stops: { long: number | undefined; end: number | undefined }
  fixture: { aside: number }
  crate: { aside: number }
  /** Marking blue on whatever the part has just come to rest against, from 0 to 1. */
  marks: Record<BuiltSeat, number>
  /** Whether the player's own zone is shown around the axis in it. */
  zone: boolean
  gears: { drop: number; turn: Vec2; egg: number }
  /** How strongly the teeth that are in the same place are shown, and then the axis that is outside its limits. */
  clash: number
  /** The room that the gears leave for the second axis. */
  strip: number
  outside: number
  cut: boolean
  view: number
  left: number
}

export type BuiltScript = {
  steps: readonly ReleaseStep[]
  shape: BuiltShape
  /** Which bores the player controls and which one that is measured from. */
  own: number
  from: number
  worst: { state: CylinderState; from: CylinderState; end: 0 | 1 }
  seats: Readonly<Record<string, BuiltSeat>>
  /** Turns of the second gear for each turn of the first. */
  ratio: number
}

/** How far off each stop the part starts, or each stop starts off the part, and how far it is turned at first. */
const [AWAY, SWUNG] = [15, 0.09]
const TRACKS = {
  lift: BUILT_HEIGHTS.float as number, slideX: 0, slideY: 0, swing: 0, aside: 0, tip: 0, pin: 0, long: 0, end: 0, fixture: 0, crate: -1,
  markFace: 0, markLong: 0, markEnd: 0, markAxis: 0, zone: 0, drop: GEARS_AWAY, turn: 0, rattle: 0, bind: 0, egg: 0, clash: 0, strip: 0, outside: 0, view: 0,
}

/** Whatever is worst at the seating face is just as bad the other way up, and only the top is in sight. */
const upright = ({ size, ends: [a, b] }: CylinderState, end: 0 | 1): CylinderState => ({ size, ends: end ? [b, a] : [a, b] })

/** Turns the engine's release steps for a part made from pieces, and the pair of gears that runs in it, into poses. */
export function makeBuiltFilm({ steps, shape, own, from, worst, seats, ratio }: BuiltScript): Timeline<BuiltPose> {
  const { base, float, crate } = BUILT_HEIGHTS
  const drawn = (state: CylinderState, other: CylinderState) => shape.body.bores.map((_, i) => shape.hole(i, i === own ? state : i === from ? other : { size: state.size, ends: [[0, 0], [0, 0]] }))
  const made = drawn(upright(worst.state, worst.end), upright(worst.from, worst.end))
  const scrap = steps.find((s) => s.kind === 'scrap')
  const [state] = scrap?.kind === 'scrap' && scrap.state.kind === 'cylinders' ? scrap.state.cylinders : []
  const other = scrap?.kind === 'scrap' && scrap.state.kind === 'cylinders' ? Object.values(scrap.state.others ?? {})[0] : undefined
  const scrapped = state && drawn(state, other ?? worst.from)

  const order = steps.flatMap((s) => (s.kind === 'seat' ? [seats[s.datum]] : []))
  const pinned = order.indexOf('axis')
  /** The pin puts the middle of the bore where it belongs, and the rest of the part goes with it. */
  const homeOf = (holes: readonly ShownCylinder[]): Vec2 => {
    const [hole, center] = [holes[from], shape.centers[from]]
    if (pinned < 0 || !hole || !center) return [0, 0]
    const [x, y] = along(hole, 0.5)
    return [center[0] - x, center[1] - y]
  }
  const [home, last] = [homeOf(made), homeOf(scrapped ?? made)]

  const { go, jump, at: valueAt } = makeTracks(TRACKS)
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let swapAt = Infinity
  let t = 0
  let seated = false
  // Back from its place first, so that the part can meet the datums one at a time. Stops that come after the pin are the ones to move.
  const start: Vec2 = pinned < 0 ? [AWAY, -AWAY] : [home[0] + 5, home[1] - 4]
  go('slideX', t, 0.5, start[0])
  go('slideY', t, 0.5, start[1])
  go('swing', t, 0.5, SWUNG)
  if (pinned >= 0) {
    go('long', t, 0.5, home[0] - AWAY)
    go('end', t, 0.5, home[1] + AWAY)
  }
  t += 0.3

  for (const step of steps) {
    switch (step.kind) {
      case 'seat': {
        const seat = seats[step.datum]
        if (!seat) throw new Error(`Nothing on this stage is datum ${step.datum}`)
        const placed = pinned >= 0 && order.indexOf(seat) > pinned
        if (seat === 'face') {
          go('lift', t + 0.3, 0.9, base)
          seated = true
        } else if (seat === 'axis') {
          go('pin', t + 0.2, 0.8, 1)
          go('slideX', t + 0.75, 0.4, home[0])
          go('slideY', t + 0.75, 0.4, home[1])
        } else {
          go('swing', t + 0.3, 0.9, 0)
          if (placed) go(seat, t + 0.3, 0.9, seat === 'long' ? home[0] : home[1])
          else go(seat === 'long' ? 'slideX' : 'slideY', t + 0.3, 0.9, 0)
        }
        const mark = ({ face: 'markFace', long: 'markLong', end: 'markEnd', axis: 'markAxis' } as const)[seat]
        go(mark, t + 1.15, 0.25, 1)
        go(mark, t + 1.7, 0.3, 0)
        counts.push([t + 1.2, step.left])
        t += 2
        break
      }
      case 'fit-gears':
        // Inspection passes it first: the axis is inside the player's own zone.
        go('zone', t, 0.1, 1)
        go('zone', t + 1.5, 0.1, 0)
        go('pin', t + 1.6, 0.6, 0)
        if (!seated) go('lift', t + 1.6, 0.7, base)
        go('drop', t + 2.1, 1.4, 0)
        t += 3.8
        break
      case 'run': {
        const tight = step.margin < -1e-6 && step.distance < step.basic
        const loose = step.margin < -1e-6 && !tight
        if (tight) {
          go('bind', t + 0.1, 1.5, 1)
          go('clash', t + 0.25, 0.3, 1)
          t += 2.2
        } else if (loose) {
          go('rattle', t + 0.1, 2.6, 1)
          go('egg', t + 1.7, 0.9, 1)
          t += 3.4
        } else {
          go('turn', t + 0.1, 3, 2 * Math.PI)
          t += 3.4
        }
        break
      }
      case 'distance':
        go('clash', t, 0.3, 0)
        go('drop', t + 0.1, 0.9, GEARS_AWAY)
        cuts.push([t + 0.95, true])
        go('view', t + 0.95, 1, 1)
        go('strip', t + 1.5, 0.5, 1)
        if (step.margin < -1e-6) go('outside', t + 2, 0.4, 1)
        t += 3.2
        break
      case 'scrap':
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('strip', t, 0.4, 0)
        go('lift', t + 0.6, 0.6, float)
        go('aside', t + 1.2, 0.8, 1)
        swapAt = t + 2
        jump('aside', swapAt, -1)
        jump('slideX', swapAt, last[0])
        jump('slideY', swapAt, last[1])
        go('aside', swapAt, 0.9, 0)
        go('lift', t + 2.9, 0.9, base)
        go('lift', t + 4.6, 0.6, float)
        go('fixture', t + 5.2, 0.9, 1)
        go('crate', t + 5.2, 0.9, 0)
        go('lift', t + 6.1, 0.6, crate)
        go('tip', t + 6.1, 0.6, 1)
        t += 7.5
        break
      default:
        throw new Error(`A part made from pieces has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => valueAt(track, time)
      const scrapping = time >= swapAt
      const [bind, rattle] = [at('bind'), at('rattle')]
      // Someone tries the crank a few times. The second gear only follows once the play is taken up.
      const crank = at('turn') + 0.035 * Math.sin(bind * 6 * Math.PI) + 0.5 * Math.sin(rattle * 6 * Math.PI) * (rattle < 1 ? 1 : 0)
      const twitch = rattle > 0 && rattle < 1 ? 0.07 * Math.sin(rattle * 58) : 0
      return {
        part: { holes: scrapping && scrapped ? scrapped : made, lift: at('lift'), slide: [at('slideX'), at('slideY')], swing: at('swing'), aside: at('aside'), tip: at('tip') },
        pin: at('pin'),
        stops: { long: order.includes('long') ? at('long') : undefined, end: order.includes('end') ? at('end') : undefined },
        fixture: { aside: at('fixture') }, crate: { aside: at('crate') },
        marks: { face: at('markFace'), long: at('markLong'), end: at('markEnd'), axis: at('markAxis') },
        zone: at('zone') > 0.5,
        gears: { drop: at('drop'), turn: [crank, -ratio * crank + twitch], egg: at('egg') },
        clash: at('clash'), strip: at('strip'), outside: at('outside'),
        cut: latest(cuts, time), view: at('view'), left: latest(counts, time),
      }
    },
  }
}
