import { featureBounds, lmcSize, mmcSize, zoneDiameter } from '../bounds/bounds'
import type { CylinderPattern, CylinderState, Segment, Vec2 } from '../model/types'
import { bestFit } from './fit'
import { createRandom } from './random'

/** Pins on one part entering matching holes on another, seated face to face. */
export type Pair = {
  pin: CylinderPattern
  pinFrame: Segment
  hole: CylinderPattern
  holeFrame: Segment
}

/**
 * Margins are on diameter: how much smaller every hole could be with the worst legal parts still
 * assembling. A negative margin is how much larger the holes would have to be.
 */
export type WorstPair = {
  margin: number
  pins: CylinderState[]
  holes: CylinderState[]
  /** Best attempt at assembly: movement of the part with the holes. Rotation in radians. */
  movement: { x: number; y: number; rotation: number }
  /** The positions that decide the margin, with the direction in which the pin meets the hole. */
  contacts: { index: number; direction: Vec2 }[]
}

/** Two patterns that meet must be drawn at the same places. */
export function requireMatch(a: Pick<CylinderPattern, 'centers'>, b: Pick<CylinderPattern, 'centers'>): void {
  if (a.centers.length !== b.centers.length) throw new Error('Pins and holes do not match')
  a.centers.forEach(([x, y], i) => {
    const [bx, by] = b.centers[i] as Vec2
    if (x !== bx || y !== by) throw new Error('Pins and holes have different basic locations')
  })
}

function requirePattern({ pin, hole }: Pair): void {
  requireMatch(pin, hole)
  if (pin.centers.length < 2) {
    throw new Error('A single pin and hole can slide into line, so tilt decides. That is not modelled yet.')
  }
}

/**
 * The gap between the two boundaries. For two or more pins this is exact, not just safe: two pins
 * displaced directly apart, against holes displaced together, cannot be relieved by any movement.
 */
export function closedFormMargin(pair: Pair): number {
  requirePattern(pair)
  return featureBounds(pair.hole, pair.holeFrame).inner.diameter - featureBounds(pair.pin, pair.pinFrame).outer.diameter
}

export type SearchOptions = {
  /** 'informed' also starts from arrangements known to be bad. 'random' does not, to test the search itself. */
  starts?: 'informed' | 'random'
  /** Number of random starts. */
  count?: number
  /** The search stops refining at this step, in radians. */
  finestStep?: number
  seed?: number
}

/** One choice of sizes: how far the two axes at each place can be pushed apart, and the play there. All on radius. */
export type Combination = { push: number; clearance: number }

/** Turns one push at a time, by less and less, for as long as that leaves more overlap. */
export function turnUntilWorst(start: number[], overlap: (angles: number[]) => number, finestStep: number): { angles: number[]; value: number } {
  let angles = start
  let value = overlap(angles)
  for (let step = Math.PI / 3; step > finestStep; step /= 2) {
    for (let improved = true; improved; ) {
      improved = false
      for (let i = 0; i < angles.length; i++) {
        for (const turn of [step, -step]) {
          const next = angles.map((a, j) => (j === i ? a + turn : a))
          const nextValue = overlap(next)
          if (nextValue > value + 1e-9) {
            angles = next
            value = nextValue
            improved = true
          }
        }
      }
    }
  }
  return { angles, value }
}

/** Which way to push each axis, and with which sizes, so that even the best movement of one part fails by most. */
export function searchPushes<C extends Combination>(centers: readonly Vec2[], choices: readonly C[], options: SearchOptions = {}): { value: number; angles: number[]; at: C } {
  const { starts = 'informed', count = 3, finestStep = 0.05, seed = 1 } = options
  const random = createRandom(seed)
  const limit = ({ push, clearance }: Combination) => push - clearance
  const combinations = [...choices].sort((a, b) => limit(b) - limit(a))

  let worst: { value: number; angles: number[]; at: C } | undefined

  for (const at of combinations) {
    // Without any movement the overlap is at most `limit`, so this combination cannot be worse.
    if (worst && limit(at) <= worst.value) break
    const clearances = centers.map(() => at.clearance)
    const overlap = (angles: number[]) => bestFit(centers, offsetsFor(angles, at.push), clearances).value

    const first = starts === 'informed' ? informedStarts(centers) : []
    const rest = Array.from({ length: count }, () => centers.map(() => random() * 2 * Math.PI))
    for (const start of [...first, ...rest]) {
      const { angles, value } = turnUntilWorst(start, overlap, finestStep)
      if (!worst || value > worst.value + 1e-9) worst = { value, angles, at }
      if (starts === 'informed' && worst.value >= limit(at) - 1e-9) break
    }
  }
  if (!worst) throw new Error('The search had nowhere to start')
  return worst
}

/**
 * Looks for the legal pair that is hardest to assemble.
 *
 * Every axis is pushed to the edge of its zone and the search turns the direction of each push.
 * Axes are kept square: tilt adds places to touch without letting either end leave the zone, and the
 * closed form shows square axes already reach the limit.
 */
export function searchWorstPair(pair: Pair, options: SearchOptions = {}): WorstPair {
  requirePattern(pair)
  const { pin, pinFrame, hole, holeFrame } = pair
  const { centers } = pin
  const { angles, at } = searchPushes(centers, [mmcSize(pin), lmcSize(pin)]
    .flatMap((pinSize) => [mmcSize(hole), lmcSize(hole)].map((holeSize) => {
      const pinPush = zoneDiameter(pin, pinFrame, pinSize) / 2
      const holePush = zoneDiameter(hole, holeFrame, holeSize) / 2
      return { pinSize, holeSize, pinPush, holePush, push: pinPush + holePush, clearance: (holeSize - pinSize) / 2 }
    })), options)
  const { value, movement, contacts } = settle(centers, angles, at)
  return { margin: -2 * value, pins: pushed(angles, at.pinSize, at.pinPush), holes: pushed(angles, at.holeSize, -at.holePush), movement, contacts }
}

/** Hole offset minus pin offset, for pins pushed along each angle and holes pushed against it. */
function offsetsFor(angles: number[], push: number): Vec2[] {
  return angles.map((a) => [-push * Math.cos(a), -push * Math.sin(a)])
}

/** Ways to push the axes that are known to be bad: all of them outward, and the two that are furthest apart away from each other. */
export function informedStarts(centers: readonly Vec2[]): number[][] {
  const mean = (k: 0 | 1) => centers.reduce((sum, c) => sum + c[k], 0) / centers.length
  const [mx, my] = [mean(0), mean(1)]
  const outward = centers.map(([x, y]) => Math.atan2(y - my, x - mx))

  // The two pins furthest apart, pushed directly away from each other.
  let pair: [number, number] = [0, 1]
  let furthest = -1
  centers.forEach(([ax, ay], i) => centers.forEach(([bx, by], j) => {
    const distance = Math.hypot(ax - bx, ay - by)
    if (i < j && distance > furthest) [furthest, pair] = [distance, [i, j]]
  }))
  const [a, b] = pair.map((i) => centers[i] as Vec2) as [Vec2, Vec2]
  const line = Math.atan2(a[1] - b[1], a[0] - b[0])
  const apart = outward.map((angle, i) => (i === pair[0] ? line : i === pair[1] ? line + Math.PI : angle))
  return [outward, apart]
}

/** Square axes, each this far from true position along its angle. */
export const pushed = (angles: readonly number[], size: number, push: number): CylinderState[] => angles.map((angle) => {
  const end: Vec2 = [push * Math.cos(angle), push * Math.sin(angle)]
  return { size, ends: [end, end] }
})

/** The best movement against these pushes, and where it still touches. */
export function settle(centers: readonly Vec2[], angles: number[], at: Combination): Pick<WorstPair, 'movement' | 'contacts'> & { value: number } {
  const offsets = offsetsFor(angles, at.push)
  const { value, x, y, rotation } = bestFit(centers, offsets, centers.map(() => at.clearance))
  const contacts: WorstPair['contacts'] = []
  centers.forEach(([cx, cy], index) => {
    const [ox, oy] = offsets[index] as Vec2
    const [dx, dy] = [ox + x - rotation * cy, oy + y + rotation * cx]
    const apart = Math.hypot(dx, dy)
    if (apart > 0 && apart - at.clearance > value - 1e-4) contacts.push({ index, direction: [-dx / apart, -dy / apart] })
  })
  return { value, movement: { x, y, rotation }, contacts }
}
