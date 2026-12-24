import { zoneDiameter } from '../bounds/bounds'
import { type Measured, zoneShift } from '../model/measured'
import type { CylinderPattern, CylinderState, Vec2 } from '../model/types'
import { type CheckedControl, conforms } from './conform'

type Bore = { feature: CylinderPattern; frames: readonly CheckedControl[] }
/** Two bores of one part, and how the frame of the second finds it. */
export type Gears = { from: Bore; to: Bore; measured: Measured }

/** `distance` is between the two axes at the face where it is furthest from `basic`: 0 for the top, and 1 for the seating face. */
export type WorstDistance = { margin: number; state: CylinderState; from: CylinderState; distance: number; basic: number; limit: number; end: 0 | 1 }

const placeOf = ({ feature, frames }: Bore) => {
  const [center] = feature.centers
  const position = frames.find((f) => f.characteristic === 'position')
  if (!center || feature.centers.length !== 1 || !position?.fixed) throw new Error('This needs one hole that its datums hold in place')
  return { center, segment: position.segment }
}

/** How far an axis may be from true position at either face. */
const reach = (bore: Bore) => Math.max(...[bore.feature.size.min, bore.feature.size.max].map((s) => zoneDiameter(bore.feature, placeOf(bore).segment, s))) / 2

/** How far one end of an axis may be from the other. */
function lean(bore: Bore): number {
  const { min, max } = bore.feature.size
  const square = bore.frames.filter((f) => f.characteristic === 'perpendicularity')
  return Math.max(...[min, max].map((s) => Math.min(...[...square.map((f) => f.segment), placeOf(bore).segment].map((segment) => zoneDiameter(bore.feature, segment, s)))))
}

export function distanceClosedForm({ from, to, measured }: Gears, limit: number): number {
  const first = measured === 'apart' ? reach(from) : measured === 'square' ? lean(from) / 2 : 0
  return limit - reach(to) - first
}

export function apart(from: Vec2, to: Vec2, a: CylinderState, b: CylinderState): [number, number] {
  return ([0, 1] as const).map((k) => Math.hypot(to[0] + b.ends[k][0] - from[0] - a.ends[k][0], to[1] + b.ends[k][1] - from[1] - a.ends[k][1])) as [number, number]
}

/** The largest share, from 0 up, that inspection still lets through. */
function furthest(passes: (share: number) => boolean): number {
  let [low, high] = [0, 1]
  while (passes(high)) high *= 2
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2
    if (passes(middle)) low = middle
    else high = middle
  }
  return low
}

const WAYS = 8

/** Makes housings, pushes both bores as far as inspection lets them go, and measures. It knows nothing of the formula. */
export function searchDistance({ from, to, measured }: Gears, limit: number): WorstDistance {
  const [a, b] = [placeOf(from).center, placeOf(to).center]
  const basic = Math.hypot(b[0] - a[0], b[1] - a[1])
  // Too close is just as bad as too far, and the first one found is the one to show. Two bores that are both
  // measured from the edges come toward each other, and one that follows the other goes away from it.
  const toward = Math.atan2(a[1] - b[1], a[0] - b[0]) + (measured === 'apart' ? 0 : Math.PI)
  const ways = Array.from({ length: WAYS }, (_, i) => toward + (i / WAYS) * 2 * Math.PI).map((t): Vec2 => [Math.cos(t), Math.sin(t)])
  const moved = (size: number, [x, y]: Vec2, by: number, other: number): CylinderState => ({ size, ends: [[x * by, y * by], [x * other, y * other]] })

  const firsts = [from.feature.size.min, from.feature.size.max].flatMap((size) => ways.flatMap((way) => {
    const passes = (state: CylinderState) => conforms(from.feature, from.frames, [state])
    const [aside, over] = [furthest((s) => passes(moved(size, way, -s, -s))), furthest((s) => passes(moved(size, way, -s, s)))]
    return [moved(size, way, -aside, -aside), moved(size, way, -over, over)]
  }))
  let worst: WorstDistance | undefined
  for (const first of firsts) {
    const shift = zoneShift(measured, first)
    const frames = to.frames.map((f) => (f.characteristic === 'position' ? { ...f, from: shift } : f))
    for (const size of [to.feature.size.min, to.feature.size.max]) {
      for (const [x, y] of ways) {
        const at = (s: number): CylinderState => ({ size, ends: [[shift[0][0] + x * s, shift[0][1] + y * s], [shift[1][0] + x * s, shift[1][1] + y * s]] })
        const state = at(furthest((s) => conforms(to.feature, frames, [at(s)])))
        apart(a, b, first, state).forEach((distance, k) => {
          const margin = limit - Math.abs(distance - basic)
          if (!worst || margin < worst.margin - 1e-9) worst = { margin, state, from: first, distance, basic, limit, end: k as 0 | 1 }
        })
      }
    }
  }
  if (!worst) throw new Error('Nothing was made')
  return worst
}
