import { featureBounds, lmcSize, mmcSize, zoneDiameter } from '../bounds/bounds'
import type { CylinderPattern, CylinderState, Segment, Vec2 } from '../model/types'
import { passesGauge, threadAxis } from './conform'
import { pushed, requireMatch, type SearchOptions, searchPushes, settle, type WorstPair } from './worst'

/**
 * Screws in the tapped holes of one part, through the holes of another that lies on it. A screw
 * cannot move over. It stands on the axis of its thread, and leans as far as the thread does.
 */
export type Screwed = {
  /** Their size is the largest diameter of the screw. */
  threads: CylinderPattern
  frame: Segment
  /** The shortest a thread can be. */
  depth: number
  hole: CylinderPattern
  holeFrame: Segment
  /** The thickest the other part can be. */
  through: number
}

/** `threads` are the tapped holes, and `pins` the screws in them, from the top of the other part down to the face. */
export type WorstScrews = WorstPair & { threads: CylinderState[] }

/** The heights that the zone runs between, above the face. A projected zone starts at the face. Without that, it is inside the part. */
const spanOf = ({ projected }: Segment, depth: number): readonly [number, number] => (projected === undefined ? [-depth, 0] : [0, projected])

function requireScrews({ threads, hole }: Screwed): void {
  requireMatch(threads, hole)
  if (threads.centers.length < 2) throw new Error('A cover on a single screw can always slide into line. That is not judged yet.')
}

/**
 * An axis can cross its zone from one side to the other, and then goes on leaning past the end of it.
 * This is the fixed fastener formula, H = F + T1 + T2 (1 + 2P/D), where P is how far the screw goes on
 * past the zone and D is how long the zone is. With the zone projected through the other part, P is zero.
 */
export function screwsClosedForm(pair: Screwed): number {
  requireScrews(pair)
  const { threads, frame, depth, hole, holeFrame, through } = pair
  const [low, high] = spanOf(frame, depth)
  const reach = zoneDiameter(threads, frame, threads.size.max) * (1 + (2 * Math.max(0, through - high)) / (high - low))
  return featureBounds(hole, holeFrame).inner.diameter - threads.size.max - reach
}

/** Tries threads that cross their zones every way, at both faces of the other part, and turns each one to where it does most harm. */
export function searchScrews(pair: Screwed, options: SearchOptions = {}): WorstScrews {
  requireScrews(pair)
  const { threads, frame, depth, hole, holeFrame, through } = pair
  const { centers } = threads
  const screw = threads.size.max
  const [low, high] = spanOf(frame, depth)
  const radius = zoneDiameter(threads, frame, screw) / 2
  const sides = [-1, 0, 1]
  const lines = sides.flatMap((a) => sides.map((b) => (z: number) => radius * (a + ((b - a) * (z - low)) / (high - low))))
  const choices = lines.flatMap((line) => [0, through].flatMap((z) => [mmcSize(hole), lmcSize(hole)].map((size) => {
    const holePush = zoneDiameter(hole, holeFrame, size) / 2
    return { line, size, holePush, push: line(z) + holePush, clearance: (size - screw) / 2 }
  })))
  const { angles, at } = searchPushes(centers, choices, options)
  const { value, movement, contacts } = settle(centers, angles, at)
  const standing = (top: number, bottom: number) => angles.map((angle): CylinderState => {
    const on = (z: number): Vec2 => [at.line(z) * Math.cos(angle), at.line(z) * Math.sin(angle)]
    return { size: screw, ends: [on(top), on(bottom)] }
  })
  return { margin: -2 * value, threads: standing(0, -depth), pins: standing(through, 0), holes: pushed(angles, at.size, -at.holePush), movement, contacts }
}

/** Do screws in these threads go through every legal part that could lie on them? */
export function screwsPass({ hole, holeFrame, threads, depth, through }: Screwed, states: readonly CylinderState[]): boolean {
  // Seen from the screws, the least opening every hole leaves is a fixed ring that each of them has to go through.
  const ring = featureBounds(hole, holeFrame).inner.diameter
  return passesGauge(threads.centers, states.map((s): CylinderState => ({ size: ring, ends: [threadAxis(s, depth, through), threadAxis(s, depth, 0)] })), threads.size.max)
}
