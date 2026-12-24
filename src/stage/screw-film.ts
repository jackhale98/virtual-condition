import { type CylinderState, lineUp, type ReleaseStep, type SectionLine, threadAxis, type Vec2, type WorstScrews } from '../engine'
import { move, type ShownCylinder } from './exaggerate'
import { SCREW, type ScrewShape, type ShownAxis } from './screw-shape'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** `aside` is how far a thing has slid off to the right, or to the left when negative. 1 is out of sight. */
export type ScrewPose = {
  base: { axes: readonly ShownAxis[]; lift: number; aside: number; tip: number }
  /** `lift` is how far it is above the face it lies on. */
  cover: { holes: readonly ShownCylinder[]; outline: readonly Vec2[]; lift: number; aside: number }
  /** `lift` is how far the screws still are from home, and `spin` how far they still turn. */
  screws: { lift: number; aside: number; spin: number; heads: boolean }
  crate: { aside: number }
  /** Marking blue where the two parts meet, from 0 to 1. */
  mark: number
  /** How clearly the zones are drawn, and how strongly whatever overlaps is shown. From 0 to 1. */
  check: number
  clash: number
  cut: boolean
  view: number
}

export type ScrewScript = { steps: readonly ReleaseStep[]; shape: ScrewShape; worst: WorstScrews }

const TRACKS = { cover: -1, coverLift: 26, screws: SCREW.high as number, spin: 1, base: 0, baseLift: 0, crate: -1, tip: 0, mark: 0, check: 0, clash: 0, view: 0 }

/** Where a cover has to lie to line up with these threads, and the screws in them as pins from its top to its underside. */
export function coverOver({ body }: ScrewShape, threads: readonly CylinderState[], holes: readonly CylinderState[]) {
  const pins = threads.map((s): CylinderState => ({ size: s.size, ends: [threadAxis(s, body.depth, body.cover), threadAxis(s, body.depth, 0)] }))
  return lineUp(body.centers, holes, pins)
}

/** Turns the engine's release steps for screws in tapped holes into poses. */
export function makeScrewFilm({ steps, shape, worst }: ScrewScript): Timeline<ScrewPose> {
  const { body } = shape
  const made = { axes: worst.threads.map((s, i) => shape.axis(i, s)), by: worst.movement }
  const scrap = steps.find((s) => s.kind === 'scrap')
  const good = scrap?.kind === 'scrap' && scrap.state.kind === 'cylinders' ? scrap.state.cylinders : undefined
  const scrapped = good && { axes: good.map((s, i) => shape.axis(i, s)), by: coverOver(shape, good, worst.holes) }
  const over = ({ by }: typeof made) => ({ holes: move(body.centers, worst.holes, by).map((s, i) => shape.hole(i, s)), outline: shape.outline(by) })
  const [first, second] = [over(made), scrapped && over(scrapped)]

  const { go, jump, at: valueAt } = makeTracks(TRACKS)
  const stops: Stop[] = []
  const cuts: [number, boolean][] = [[0, false]]
  let swapAt = Infinity
  let t = 0

  for (const step of steps) {
    switch (step.kind) {
      case 'lay':
        go('cover', t + 0.2, 1, 0)
        go('coverLift', t + 1.1, 0.8, 0)
        go('mark', t + 1.8, 0.2, 1)
        go('mark', t + 2.2, 0.3, 0)
        t += 2.6
        break
      case 'screws': {
        const jams = step.margin < -1e-6
        // A screw that does not go in stands on the edge of its hole.
        const stop = SCREW.end + body.cover
        go('screws', t + 0.1, jams ? 0.8 : 1.4, jams ? stop : 0)
        go('spin', t + 0.1, 1.4, 0)
        if (jams) {
          go('screws', t + 0.9, 0.14, stop + 2.5)
          go('screws', t + 1.04, 0.14, stop)
          go('clash', t + 1, 0.4, 1)
        }
        go('check', t + 1.4, 0.4, 1)
        t += 2.6
        break
      }
      case 'section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        t += 2.2
        break
      case 'scrap': {
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('check', t, 0.4, 0)
        go('screws', t + 0.6, 0.7, SCREW.high)
        go('coverLift', t + 1.05, 0.6, 26)
        go('base', t + 1.5, 0.8, 1)
        swapAt = t + 2.3
        jump('base', swapAt, -1)
        go('base', swapAt, 0.9, 0)
        go('coverLift', t + 3.2, 0.7, 0)
        go('spin', t + 3.2, 0.1, 1)
        go('screws', t + 3.95, 1.1, 0)
        go('spin', t + 3.95, 1.1, 0)
        go('screws', t + 5.7, 0.6, SCREW.high)
        go('coverLift', t + 6.15, 0.5, 26)
        go('cover', t + 6.4, 0.8, 1)
        go('baseLift', t + 6.6, 0.7, 52)
        go('crate', t + 6.9, 0.9, 0)
        go('baseLift', t + 7.9, 0.6, 4)
        go('tip', t + 7.9, 0.6, 1)
        t += 9
        break
      }
      default:
        throw new Error(`A plate with tapped holes has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => valueAt(track, time)
      const now = time >= swapAt && scrapped && second ? { axes: scrapped.axes, over: second } : { axes: made.axes, over: first }
      return {
        base: { axes: now.axes, lift: at('baseLift'), aside: at('base'), tip: at('tip') },
        cover: { ...now.over, lift: at('coverLift'), aside: at('cover') },
        screws: { lift: at('screws'), aside: Math.max(0, at('cover')), spin: at('spin'), heads: true },
        crate: { aside: at('crate') },
        mark: at('mark'), check: at('check'), clash: time >= swapAt ? 0 : at('clash'),
        cut: latest(cuts, time), view: at('view'),
      }
    },
  }
}

/** Where to cut, on the stage. */
export const turnedLine = ({ centers, turn }: ScrewShape, { direction }: SectionLine, index: number): { through: Vec2; direction: Vec2 } =>
  ({ through: centers[index] as Vec2, direction: turn([direction[0], direction[1]]) })
