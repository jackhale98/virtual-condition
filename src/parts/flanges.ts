import type { Behind, Control, CylinderPattern, Feature, Part, SizeLimits, Studs, Vec2 } from '../engine'
import { threadSize } from './bores'
import { flatness, onAxis, squareTo } from './callouts'
import type { VesselFit } from './machines'

/**
 * A round flange with holes evenly spaced on a circle, such as those that hold a vessel and its head together. It seats on
 * its face, datum A. What centers it is datum B: the bore through it, or a round lip that stands out of the face. A
 * small hole, datum C, says which way round it goes.
 */
export type RoundFlange = {
  id: string
  thickness: SizeLimits
  /** Its place is measured from the other datums. With a letter it is a datum as well, though nothing seats on it. */
  outside: { size: SizeLimits; position: number; datum?: string | undefined }
  middle: ({ bore: SizeLimits } | { lip: SizeLimits; high: SizeLimits }) & { square: number }
  /** In line with the first hole of the pattern. `on` is the diameter of the circle it is on, which can't be that of the pattern. It does not go through. */
  index: { on: number; size: SizeLimits; deep: SizeLimits; position: number }
  /** The holes are clearance holes of a `size`, or tapped for a `thread` that is so `deep`. */
  pattern: { id: string; on: number; places: number; statedCount: number; controls: Control[] } & ({ size: SizeLimits } | { thread: string; deep: SizeLimits })
  behind: Behind
  /** For every surface without a frame of its own. */
  profile: number
}

const onCircle = (across: number, degrees: number): Vec2 => { const a = (degrees / 180) * Math.PI; return [(across / 2) * Math.cos(a), (across / 2) * Math.sin(a)] }
const about = (size: number): SizeLimits => ({ min: size, max: size })

export function roundFlange({ id, thickness, outside, middle, index, pattern, behind, profile }: RoundFlange): Part {
  const round = (name: string, material: CylinderPattern['material'], size: SizeLimits, more: Partial<CylinderPattern> = {}): CylinderPattern =>
    ({ kind: 'cylinders', id: name, material, centers: [[0, 0]], size, statedCount: 1, squareTo: 'face', ...more })
  const center = 'bore' in middle ? round('bore', 'internal', middle.bore) : round('lip', 'external', middle.lip, { height: middle.high })
  if (behind.across >= outside.size.min || (behind.inside ?? 0) >= Math.min(center.size.min, behind.across)) throw new Error(`What ${id} is the end of has to be narrower than it, and open no wider than its middle`)
  const { id: name, on, places, statedCount, controls } = pattern
  const holes = 'thread' in pattern ? { size: about(threadSize(pattern.thread)), thread: pattern.thread, deep: pattern.deep } : { size: pattern.size }
  const [inner, outer] = [on / 2 - holes.size.max / 2, on / 2 + holes.size.max / 2]
  if (inner <= center.size.max / 2 || outer >= outside.size.min / 2) throw new Error(`The holes of ${id} have to be between its middle and its outside`)
  if ('thread' in pattern && pattern.deep.max >= thickness.min) throw new Error(`The threads of ${id} go through it, so they are not ${pattern.deep.max} deep`)
  const [near, far] = [index.on / 2 - index.size.max / 2, index.on / 2 + index.size.max / 2]
  if (near <= center.size.max / 2 || (far >= inner && near <= outer) || far >= outside.size.min / 2 || index.deep.max >= thickness.min) throw new Error(`There is no room for the index hole of ${id} there`)
  const features: Feature[] = [
    { kind: 'plane', id: 'face', normal: 'z' },
    center,
    round('index', 'internal', index.size, { centers: [onCircle(index.on, 0)], deep: index.deep }),
    round('outside', 'external', outside.size, { height: thickness }),
    round(name, 'internal', holes.size, { ...holes, centers: Array.from({ length: places }, (_, i) => onCircle(on, (360 * i) / places)), statedCount }),
  ]
  return {
    id, features, thickness,
    datumFeatures: [
      { letter: 'A', feature: 'face', attach: 'surface' }, { letter: 'B', feature: center.id, attach: 'size' }, { letter: 'C', feature: 'index', attach: 'size' },
      ...(outside.datum === undefined ? [] : [{ letter: outside.datum, feature: 'outside', attach: 'size' as const }]),
    ],
    seating: ['A', 'B', 'C'],
    looks: { general: profile, behind },
    controls: [
      flatness('face', 0.05), { ...squareTo(center.id, middle.square, 'A'), target: { feature: center.id, attach: 'size' }, segments: [{ value: middle.square, diameter: true, datums: [{ letter: 'A' }] }] },
      onAxis('index', index.position, 'A', 'B'), onAxis('outside', outside.position, 'A', 'B'), ...controls,
    ],
  }
}

/** The parts of a flange by what they do, or nothing if this is not one. */
export function flangeOf(part: Part) {
  const { looks, features, thickness } = part
  if (!looks || !('behind' in looks) || !thickness) return undefined
  const round = (...ids: string[]) => features.find((f): f is CylinderPattern => f.kind === 'cylinders' && ids.includes(f.id))
  const [center, index, outside] = [round('bore', 'lip'), round('index'), round('outside')]
  const pattern = features.find((f): f is CylinderPattern => f.kind === 'cylinders' && f.centers.length > 1)
  if (!center || !index || !outside || !pattern) throw new Error(`${part.id} is not a whole flange`)
  return { center, index, outside, pattern, behind: looks.behind, general: looks.general, thickness }
}

/** How a vessel with a bore, a head with a lip and the studs between them go together, or nothing if these two parts are something else. */
export function vesselOf(vessel: Part, head: Part, stud: Studs): VesselFit | undefined {
  const [under, over] = [flangeOf(vessel), flangeOf(head)]
  const [first] = under?.pattern.centers ?? []
  if (!under?.pattern.deep || !first || !over?.center.height || under.center.material !== 'internal' || over.center.material !== 'external') return undefined
  const middle = ({ min, max }: SizeLimits) => (min + max) / 2
  return {
    outside: middle(under.outside.size), thick: middle(under.thickness), bore: under.center.size.min, shell: under.behind.across, stud,
    circle: 2 * Math.hypot(...first), places: under.pattern.centers.length, deep: under.pattern.deep.min,
    head: { outside: middle(over.outside.size), thick: over.thickness.max, hole: over.pattern.size.min, lip: over.center.size.max, high: over.center.height.max, inside: over.behind.inside ?? 0, dome: over.behind.across },
  }
}
