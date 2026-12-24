import type { CylinderState, ReleaseStep } from '../engine'
import { BORE_HEIGHTS, type BoreShape } from './bore-shape'
import type { ShownCylinder } from './exaggerate'
import { labelOf, type Stop, type Timeline } from './timeline'
import { latest, makeTracks } from './tracks'

/** What a datum on this part is: the seating face, one of the two sides on a stop, the axis of the boss, or its shoulder. */
export type BoreSeat = 'face' | 'long' | 'end' | 'axis' | 'shoulder'

export type BorePose = {
  /** `outer` is the radius of the boss, if there is one. `slide` is how far the part still is from its stops, along itself. */
  part: { hole: ShownCylinder; outer: number; lift: number; slide: readonly [number, number]; aside: number; tip: number }
  /** What holds the part: a base with stops, or a collet. `gap` is how far the collet is above the shoulder, and `open` runs from 0 for closed to 1. */
  fixture: { aside: number; gap: number; open: number }
  crate: { aside: number }
  /** Marking blue on whatever the part has just come to rest against, from 0 to 1. */
  marks: Record<BoreSeat, number>
  /** How clearly the limit is drawn, and how strongly whatever is past it is shown. From 0 to 1. */
  check: number
  clash: number
  cut: boolean
  view: number
  left: number
}

export type BoreScript = {
  steps: readonly ReleaseStep[]
  shape: BoreShape
  worst: { state: CylinderState; outer?: number }
  /** What each datum letter is on this part. */
  seats: Readonly<Record<string, BoreSeat>>
}

/** How far off each stop the part starts, and how far above the shoulder the collet does. */
const AWAY = 16
export const COLLET = { high: 34, near: 5 } as const

const TRACKS = {
  lift: 0, slideX: 0, slideY: 0, aside: 0, fixture: 0, gap: COLLET.high as number, open: 1, crate: -1, tip: 0,
  face: 0, long: 0, end: 0, axis: 0, shoulder: 0, check: 0, clash: 0, view: 0,
}

/** Turns the engine's release steps for one located bore into poses. */
export function makeBoreFilm({ steps, shape, worst, seats }: BoreScript): Timeline<BorePose> {
  const housing = shape.body.form === 'housing'
  const { base, float, crate } = BORE_HEIGHTS
  const rest = housing ? base : 0
  const made = shape.hole(shape.across(worst.state))
  const outer = shape.outer?.radius(worst.outer ?? 0) ?? 0
  const scrap = steps.find((s) => s.kind === 'scrap')
  const [state] = scrap?.kind === 'scrap' && scrap.state.kind === 'cylinders' ? scrap.state.cylinders : []
  const scrapped = state && shape.hole(state)

  const { go, jump, at: valueAt } = makeTracks({ ...TRACKS, lift: housing ? float : 0, fixture: housing ? 0 : -1 })
  const stops: Stop[] = []
  const counts: [number, number][] = [[0, 6]]
  const cuts: [number, boolean][] = [[0, false]]
  let swapAt = Infinity
  let t = 0
  if (housing) {
    // Back from the stops first, so that the part can meet the datums one at a time.
    go('slideX', t, 0.5, AWAY)
    go('slideY', t, 0.5, AWAY)
  } else go('fixture', t, 0.6, 0)
  t += 0.3

  /** Lifts whatever stops the part from being taken away, and puts it back. */
  const clear = (at: number) => { if (housing) go('lift', at, 0.6, float); else go('gap', at, 0.6, COLLET.high + 12) }
  const restore = (at: number) => { if (housing) go('lift', at, 0.9, rest); else go('gap', at, 0.9, 0) }

  for (const step of steps) {
    switch (step.kind) {
      case 'seat': {
        const seat = seats[step.datum]
        if (!seat) throw new Error(`Nothing on this stage is datum ${step.datum}`)
        if (seat === 'axis') {
          go('gap', t + 0.3, 0.7, COLLET.near)
          go('open', t + 1, 0.2, 0)
        } else {
          const [track, to] = ({ face: ['lift', rest], long: ['slideY', 0], end: ['slideX', 0], shoulder: ['gap', 0] } as const)[seat]
          go(track, t + 0.3, 0.9, to)
        }
        go(seat, t + 1.15, 0.25, 1)
        go(seat, t + 1.7, 0.3, 0)
        counts.push([t + 1.2, step.left])
        t += 2
        break
      }
      case 'offset':
      case 'wall':
        go('check', t + 0.2, 0.5, 1)
        // The judge's own limit. The smallest miss there can be is 0.0005, and it must still show red.
        if (step.margin < -1e-6) go('clash', t + 0.8, 0.4, 1)
        t += 2
        break
      case 'offset-section':
      case 'wall-section':
        cuts.push([t, true])
        go('view', t, 1, 1)
        t += 2.2
        break
      case 'scrap': {
        cuts.push([t, false])
        go('view', t, 0.8, 0)
        go('check', t, 0.4, 0)
        clear(t + 0.6)
        go('aside', t + 1.2, 0.8, 1)
        swapAt = t + 2
        jump('aside', swapAt, -1)
        go('aside', swapAt, 0.9, 0)
        restore(t + 2.9)
        go('check', t + 3.8, 0.4, 1)
        go('check', t + 5, 0.2, 0)
        clear(t + 5.2)
        go('fixture', t + 5.8, 0.9, 1)
        // The nozzle stood on the bench, so it has to be lifted before the box can come in under it.
        if (!housing) go('lift', t + 5.8, 0.6, float)
        go('crate', t + (housing ? 5.8 : 6.4), 0.9, 0)
        t += housing ? 6.7 : 7.3
        go('lift', t, 0.6, crate)
        go('tip', t, 0.6, 1)
        t += 1.4
        break
      }
      default:
        throw new Error(`A bore has no "${step.kind}"`)
    }
    stops.push({ at: t, label: labelOf(step), step })
  }

  return {
    duration: t,
    stops,
    poseAt(time) {
      const at = (track: keyof typeof TRACKS) => valueAt(track, time)
      const scrapping = time >= swapAt
      return {
        part: { hole: scrapping && scrapped ? scrapped : made, outer, lift: at('lift'), slide: [at('slideX'), at('slideY')], aside: at('aside'), tip: at('tip') },
        fixture: { aside: at('fixture'), gap: at('gap'), open: at('open') },
        crate: { aside: at('crate') },
        marks: { face: at('face'), long: at('long'), end: at('end'), axis: at('axis'), shoulder: at('shoulder') },
        check: at('check'), clash: scrapping ? 0 : at('clash'),
        cut: latest(cuts, time), view: at('view'), left: latest(counts, time),
      }
    },
  }
}
