import type { Control, CylinderPattern, Part, SizeLimits, Vec2 } from '../engine'
import { flatness, onAxis, profile, squareTo } from './callouts'

const about = (size: number, by: number): SizeLimits => ({ min: size - by, max: size + by })
const alone = (id: string, material: CylinderPattern['material'], center: Vec2, size: SizeLimits, height?: SizeLimits): CylinderPattern =>
  ({ kind: 'cylinders', id, material, centers: [center], size, statedCount: 1, squareTo: 'face', ...(height && { height }) })

/** `size` is the width and height of the housing, and `at` is where the bore is from its two datum edges. */
export type Housing = { id: string; size: Vec2; at: Vec2; bore: SizeLimits; thickness?: SizeLimits | undefined; controls: Control[] }

/** A housing that sits against two stops, with one bore measured from them. */
export const housingWithBore = ({ id, size, at, bore, thickness = about(14, 0.2), controls }: Housing): Part =>
  stopped({ id, size, thickness, controls }, alone('bore', 'internal', at, bore))

export type StoppedPlate = {
  id: string
  /** Width and height between hole centers. The plate is 20 wider on every side. Without a width it is 80 wide, with one row of two holes down its middle. */
  rect: Vec2
  thickness: SizeLimits
  statedCount: number
  controls: Control[]
}

/** Holes in the corners of a plate that sits against two stops, all measured from those. With a thread, the holes are tapped right through. */
export function plateAgainstStops({ id, rect: [w, h], thickness, statedCount, controls }: StoppedPlate, holes: { size: SizeLimits } | { thread: string }): Part {
  const [side, top] = [w > 0 ? 20 : 40, 20 + h]
  const tapped = 'thread' in holes
  const corners: Vec2[] = [[side + w, top], [side, top], [side, 20], [side + w, 20]]
  return stopped({ id, size: [w + 2 * side, h + 40], thickness, controls }, {
    kind: 'cylinders', id: tapped ? 'threads' : 'holes', material: 'internal', centers: w > 0 ? corners : corners.slice(1, 3),
    size: tapped ? about(threadSize(holes.thread), 0) : holes.size, statedCount, squareTo: 'face', ...(tapped && { thread: holes.thread }),
  })
}

/** Such as M8×1.25-6H: the size, the pitch, and the class of an internal thread. */
export const THREAD = /^M(\d+(?:\.\d+)?)×\d+(?:\.\d+)?-\d[GH]$/
/** The diameter of the screw that goes in. */
export function threadSize(thread: string): number {
  const size = THREAD.exec(thread)?.[1]
  if (!size) throw new Error(`"${thread}" is not a thread such as M8×1.25-6H`)
  return Number(size)
}

/** A flat part whose holes and free sides are measured from its face and two of its sides. */
function stopped({ id, size: [w, h], thickness, controls }: Pick<Housing, 'id' | 'size' | 'controls'> & { thickness: SizeLimits }, holes: CylinderPattern): Part {
  return {
    id,
    features: [
      { kind: 'plane', id: 'face', normal: 'z' },
      { kind: 'plane', id: 'long-stop', normal: 'y', length: w },
      { kind: 'plane', id: 'end-stop', normal: 'x', length: h },
      holes,
      { kind: 'edge', id: 'edge', stations: [[w, 0], [w, h], [0, h]], squareTo: 'face', between: ['D', 'E'] },
    ],
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' },
      { letter: 'B', feature: 'long-stop', attach: 'surface' },
      { letter: 'C', feature: 'end-stop', attach: 'surface' },
    ],
    seating: ['A', 'B', 'C'],
    thickness,
    controls: [flatness('face', 0.05), squareTo('long-stop', 0.05, 'A'), squareTo('end-stop', 0.05, 'A', 'B'), profile('edge', 1, 'A', 'B', 'C'), ...controls],
  }
}

/** How far the boss stands out of the flange, and the flange: how wide and how thick. */
export type Flanged = { height: SizeLimits; flange: SizeLimits; thickness: SizeLimits }
const FLANGED: Flanged = { height: about(26, 0.5), flange: about(50, 0.5), thickness: about(8, 0.2) }

/** A round flange with a boss on it, and a bore through both. Everything is measured from the axis of the boss. */
export function bossWithBore({ id, boss, bore, layout: { height, flange, thickness } = FLANGED, controls }: { id: string; boss: SizeLimits; bore: SizeLimits; layout?: Flanged | undefined; controls: Control[] }): Part {
  return {
    id,
    features: [
      alone('boss', 'external', [0, 0], boss, height),
      { kind: 'plane', id: 'face', normal: 'z' },
      alone('flange', 'external', [0, 0], flange, thickness),
      alone('bore', 'internal', [0, 0], bore),
    ],
    datumFeatures: [
      { letter: 'A', feature: 'boss', attach: 'size' },
      { letter: 'B', feature: 'face', attach: 'surface' },
    ],
    seating: ['A', 'B'],
    thickness,
    controls: [squareTo('face', 0.1, 'A'), onAxis('flange', 0.5, 'A'), ...controls],
  }
}
