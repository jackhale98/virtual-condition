import type { ReleaseStep, Vec2, WorstShells } from '../engine'
import { standing } from '../parts/machines/drill'
import { closed, type ShellsShape } from './shells-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'
import { RIGHT } from './view'

/** How everything stands at one moment. Lengths are as drawn, in mm. What is `aside` is out of sight at 1 and at -1. */
export type ShellsPose = {
  /** Which way the nose points on the bench, in radians. */
  yaw: number
  /** From lying on the back of the player's half, 0, to standing on its battery, 1. */
  roll: number
  /** The whole drill: across its own axis, off to the side, how high the motor's axis is, and forward as it drives a screw. */
  shift: number
  aside: number
  lift: number
  feed: number
  /** The player's half: how far above its place, how far turned over, how far turned and off its place on the pins, and off to the side. */
  own: { up: number; over: number; swing: number; slide: Vec2 }
  /** The plate that it is checked on, and how far up its two pins are. */
  plate: { aside: number; pins: Vec2 }
  /** The motor: how high above the bench side of its groove, and how far from the middle of the space it is. */
  motor: { up: number; off: Vec2; turn: number }
  /** The other half, above where its face meets the first one. */
  mate: { aside: number; up: number }
  battery: number
  wood: number
  marks: { face: number; first: number; second: number }
  zone: number
  clash: number
  cut: boolean
  /** Where the parts turned down before lie, and how far those that are taken back have left. */
  pallet: { aside: number; gone: number }
  room: { width: number; height: number; middle: number }
  view: number
  left: number
}

/** Which way the nose points: lying down, so that the end of the barrel can be seen, and standing, seen from its side. */
const across = Math.atan2(RIGHT[1], RIGHT[0])
export const YAW = { lying: across - 0.87, standing: across + 0.12, pallet: across - 0.3 } as const
/** The top of the checking plate, how far the half floats above it, and how far things are raised. */
export const [PLATE, RAISED] = [12, 74]
export const ROOMS = {
  part: { width: 226, height: 168, middle: 18 }, drill: { width: 296, height: 262, middle: 92 }, pallet: { width: 306, height: 190, middle: 14 },
} as const
/** While the half turns over, which takes it high above the bench. */
const TURNING = { width: 272, height: 214, middle: 54 }
/** Halfway along the grip, from the axis of the motor, so that a half lying down is in the middle of the picture. */
export const middleOf = ({ body: { half, cradle } }: ShellsShape): number => {
  const ys = half.grip.map((p) => p[1])
  return (Math.min(...ys) + cradle.at + half.barrel.wide / 2) / 2 - cradle.at
}

/** The player's half lying on its back by itself, which is how the bench starts. */
export function lying(shape: ShellsShape): ShellsPose {
  const { high } = shape.body
  return {
    yaw: YAW.lying, roll: 0, shift: -middleOf(shape), aside: 0, lift: high + 1, feed: 0,
    own: { up: 0, over: 0, swing: 0, slide: [0, 0] }, plate: { aside: 1, pins: [0, 0] }, motor: { up: RAISED, off: [0, 0], turn: 0 }, mate: { aside: 1, up: RAISED },
    battery: 1, wood: 1, marks: { face: 0, first: 0, second: 0 }, zone: 0, clash: 0, cut: false, pallet: { aside: 1, gone: 0 }, room: ROOMS.part, view: 0, left: 6,
  }
}

export type ShellsScript = { steps: readonly ReleaseStep[]; shape: ShellsShape; worst: WorstShells; margin: number }

/** Turns the engine's release steps for a pair of halves into poses. */
export function makeShellsFilm({ steps, shape, worst, margin }: ShellsScript): Timeline<ShellsPose> {
  const { body: { high, half, cradle } } = shape
  /** From the motor's axis down to the end of the foot. */
  const foot = cradle.at - Math.min(...half.grip.map((p) => p[1]))
  const fits = margin > -1e-6
  const tight = !fits && worst.why === 'tight'
  const radius = shape.drawn(worst.size / 2)
  const [lower] = shape.arcs({ offsets: worst.halves[0] })
  const [upper] = shape.arcs({ offsets: worst.halves[1] })
  // The search may go a millionth past the limit, which would hold the halves a hair apart where they really just meet.
  const found = closed(lower, upper, radius)
  const { open, rests } = tight ? found : { open: 0, rests: Math.min(0, found.rests) }
  const start = lying(shape)
  const [face, sideways] = [PLATE - start.lift, middleOf(shape)]
  const { part, drill, pallet } = ROOMS

  const { go, steady, at: valueAt } = makeTracks({
    yaw: YAW.lying as number, roll: 0, shift: sideways, aside: 0, lift: start.lift, feed: 0,
    up: face + 34, over: 1, swing: 0.1, slideX: 10, slideY: 7, plate: 0, first: 0, second: 0,
    motor: RAISED + 40, turn: 0, rattle: 0, mateAside: 1, mate: RAISED, battery: 1, wood: 1,
    markFace: 0, markFirst: 0, markSecond: 0, zone: 0, clash: 0, palletAside: 1, gone: 0,
    width: part.width as number, height: part.height as number, middle: part.middle as number, view: 0,
  })
  const frame = (at: number, seconds: number, { width, height, middle }: ShellsPose['room']) => { go('width', at, seconds, width); go('height', at, seconds, height); go('middle', at, seconds, middle) }
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let t = 0.3
  let seated = 0
  let upright = false

  for (const step of steps) {
    switch (step.kind) {
      case 'seat': {
        const mark = (['markFace', 'markFirst', 'markSecond'] as const)[seated]
        if (!mark) throw new Error('A half has only three things to be held by')
        if (mark === 'markFace') go('up', t + 0.3, 0.9, face)
        else {
          go(mark === 'markFirst' ? 'first' : 'second', t + 0.5, 0.6, 1)
          if (mark === 'markFirst') { go('slideX', t + 0.3, 0.6, 0); go('slideY', t + 0.3, 0.6, 0) } else go('swing', t + 0.3, 0.6, 0)
        }
        go(mark, t + 1.15, 0.25, 1)
        go(mark, t + 1.7, 0.3, 0)
        counts.push([t + 1.2, step.left])
        seated++
        t += 2
        break
      }
      case 'mount':
        frame(t, 0.8, TURNING)
        go('up', t, 0.7, face + 78)
        go('plate', t + 0.5, 0.9, 1)
        go('over', t + 0.7, 0.9, 0)
        go('shift', t + 0.7, 0.9, -sideways)
        go('up', t + 1.6, 0.7, 0)
        frame(t + 1.7, 0.8, part)
        // Inspection passes it: the groove is inside the player's own zone.
        go('zone', t + 2.3, 0.1, 1)
        go('zone', t + 3.9, 0.1, 0)
        go('motor', t + 4, 1, 0)
        t += 5.4
        break
      case 'shut':
        go('mateAside', t, 1, 0)
        go('mate', t + 1.1, 0.9, 0)
        if (tight) {
          // It is pushed down twice more, and stays where it is.
          for (const again of [2.1, 2.7]) { go('mate', t + again, 0.25, 7); go('mate', t + again + 0.25, 0.2, 0) }
          go('clash', t + 2, 0.1, 1)
        }
        t += tight ? 3.8 : 2.8
        break
      case 'work':
        upright = true
        frame(t, 1.4, drill)
        go('lift', t, 0.7, start.lift + 60)
        go('yaw', t + 0.4, 1.2, YAW.standing)
        go('roll', t + 0.4, 1.2, 1)
        go('shift', t + 0.4, 1.2, 0)
        go('lift', t + 0.9, 0.9, standing(shape.body))
        go('battery', t + 1.7, 0.9, 0)
        go('wood', t + 2, 1, 0)
        steady('turn', t + 3.1, 3.4, 9)
        if (fits) {
          go('feed', t + 3.4, 2.8, 1)
          t += 6.8
        } else {
          steady('rattle', t + 3.1, 3.4, 1)
          go('feed', t + 3.4, 2.4, 0.22)
          go('clash', t + 3.3, 0.1, 1)
          t += 6.8
        }
        break
      case 'shut-section':
        go('wood', t, 0.6, 1)
        cuts.push([t + 0.6, true])
        go('view', t + 0.6, 1.1, 1)
        frame(t + 0.6, 1.1, upright ? { width: 132, height: 98, middle: standing(shape.body) - 6 } : { width: 142, height: 98, middle: high })
        if (!upright) go('shift', t + 0.6, 1.1, 14)
        t += 3.6
        break
      case 'sort':
        cuts.push([t, false])
        go('clash', t, 0.1, 0)
        go('view', t, 0.9, 0)
        go('aside', t + 0.3, 1, -1)
        frame(t + 0.3, 1, pallet)
        go('palletAside', t + 0.7, 1.1, 0)
        go('gone', t + 2.1, 1.6 + 0.16 * step.back, 1)
        t += 4.3 + 0.16 * step.back
        break
      default:
        throw new Error(`Two halves of a housing have no "${step.kind}"`)
    }
    stops.push({ at: t, label: step.kind === 'mount' ? 'Motor in' : step.kind === 'work' ? 'Pull the trigger' : labelOf(step), step })
  }

  /** How far the middle of the motor is from the middle of the space, when it lies at the bottom of it. */
  const slack = open > 0 ? 0 : -rests
  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: Parameters<typeof valueAt>[0]) => valueAt(track, time)
      const [roll, rattle] = [at('roll'), at('rattle')]
      const down = roll * (Math.PI / 2)
      const over = at('over') * Math.PI
      const shaking = rattle > 0 && rattle < 1
      // While it rattles, it goes around in the space that it has, now one way and now the other.
      const angle = shaking ? rattle * 90 + 1.4 * Math.sin(rattle * 31) : -Math.PI / 2 - down
      return {
        yaw: at('yaw'), roll, shift: at('shift'), aside: at('aside'), lift: Math.max(at('lift'), foot * Math.sin(down) + high * Math.cos(down) + 0.5), feed: at('feed'),
        // It turns over around the motor's axis, so its foot swings down below that.
        own: { up: Math.max(at('up'), foot * Math.sin(over) + high * Math.max(0, Math.cos(over)) - start.lift + (PLATE + 3) * Math.sin(over)), over: over / Math.PI, swing: at('swing'), slide: [at('slideX'), at('slideY')] },
        plate: { aside: at('plate'), pins: [at('first'), at('second')] },
        motor: { up: at('motor') + (open > 0 ? rests : 0), off: [slack * Math.cos(angle), slack * Math.sin(angle)], turn: at('turn') },
        mate: { aside: at('mateAside'), up: at('mate') + open }, battery: at('battery'), wood: at('wood'),
        marks: { face: at('markFace'), first: at('markFirst'), second: at('markSecond') }, zone: at('zone'),
        clash: shaking ? (Math.sin(rattle * 70) > 0.2 ? at('clash') : 0) : at('clash'),
        cut: latest(cuts, time), pallet: { aside: at('palletAside'), gone: at('gone') },
        room: { width: at('width'), height: at('height'), middle: at('middle') }, view: at('view'), left: latest(counts, time),
      }
    },
  }
}
