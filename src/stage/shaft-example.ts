import { controlsOn, firstSegment, type Part, requireFeature, type Section, type SizeLimits, turnedHold, type TurnedHold, type Vec2 } from '../engine'
import { extremes, type Ring, sectionAt, type ShaftPlan, turned } from './shaft-shape'

/** What the as-made rules set on a shaft. Everything but the size is a share of what the drawing allows. */
export type ShaftMade = {
  /** The size of the surface in its middle, in mm. */
  size: number
  /** How far its axis is off the datum axis. */
  off: number
  /** How much larger one end is than the other. */
  taper: number
  journal: number
  wobble: number
  /** How long the surface and the journals are, from 0 for the shortest to 1. */
  long: number
  ends: number
}

/** How far a surface that nothing controls is shown to move, in mm. Only an illustration. */
export const LOOSE = 0.4

export type ExampleShaft = {
  hold: TurnedHold
  /** The two ends of the surface. */
  sections: [Section, Section]
  /** How far one ring moves as the shaft turns, and how much the radius changes from end to end. */
  movement: number
  taper: number
}

/**
 * One surface the drawing allows. The axis is moved first, and the taper gets what is left: with total runout
 * they share one tolerance, and with circular runout only the size limits or cylindricity hold the taper.
 */
export function exampleShaft(part: Part, featureId: string, { size, off, taper }: Pick<ShaftMade, 'size' | 'off' | 'taper'>): ExampleShaft {
  const { size: limits } = requireFeature(part, featureId, 'turned')
  const hold = turnedHold(part, featureId)
  const { ring = LOOSE, whole = Infinity, form = Infinity } = hold
  const movement = Math.max(0, off * Math.min(ring, whole))
  const room = Math.max(0, Math.min(limits.max - size, size - limits.min, whole - movement, form))
  const change = taper * room
  const offset: Vec2 = [movement / 2, 0]
  return { hold, movement, taper: change, sections: [{ size: size + change, offset }, { size: size - change, offset }] }
}

/** How the surface wanders where nothing ties it to the axis. As drawn, at its two ends. */
export function shaftDrift({ free }: TurnedHold, reach: number, phase: number): [Vec2, Vec2] {
  if (!free.length) return [[0, 0], [0, 0]]
  const at = (a: number, b: number): Vec2 => [reach * Math.sin(phase * 0.6 + a), reach * Math.cos(phase * 0.45 + b)]
  return [at(1.1, 0.2), at(3.4, 1.7)]
}

export type Space = { rings: Ring[]; joined: boolean }
/**
 * Where the frames keep a surface, as drawn, at these shares of the way along. Runout is about the datum axis, so its
 * space goes with the surface only where nothing ties that to an axis. Cylindricity is about the surface by itself, so its space always does.
 */
export function spacesOf({ hold, sections }: Pick<ExampleShaft, 'hold' | 'sections'>, { factor, reach, along }: { factor: number; reach: (actual: number) => number; along: (share: number) => number }, off: readonly [Vec2, Vec2], turn: number, shares: readonly number[]): { runout?: Space; form?: Space } {
  const { ring, whole, form } = hold
  const { high, low } = extremes(sections)
  const at = (share: number, middle: number, wide: number, own: number): Ring => {
    const { offset } = sectionAt(sections, share)
    const center = ([0, 1] as const).map((k) => own * offset[k] + off[0][k] * (1 - share) + off[1][k] * share) as [number, number]
    return { u: along(share), inner: reach(middle - wide / 2), outer: reach(middle + wide / 2), center: turned(center, turn) }
  }
  const allowed = whole ?? ring
  const even = (sections[0].size + sections[1].size) / 4
  return {
    ...(allowed !== undefined && { runout: { joined: whole !== undefined, rings: shares.map((s) => at(s, whole !== undefined ? (high + low) / 2 : sectionAt(sections, s).size / 2, allowed, 0)) } }),
    ...(form !== undefined && { form: { joined: true, rings: shares.map((s) => at(s, even, form, factor)) } }),
  }
}

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
const half = ({ min, max }: SizeLimits) => (max - min) / 2

/** The three parts of a shaft in order, and what the drawing says about the two journals. */
export function shaftParts(part: Part, featureId: string) {
  const all = part.features.flatMap((f) => (f.kind === 'turned' ? [f] : []))
  const [first, surface, last] = all
  if (!first || surface?.id !== featureId || !last || !first.length || !surface.length || !last.length) throw new Error(`${part.id} is not a shaft with two journals`)
  const runout = controlsOn(part, first.id).find((c) => c.characteristic === 'total-runout')
  return {
    first, surface, last, size: first.size, runout: runout ? firstSegment(runout).value : 0,
    lengths: { surface: surface.length, journal: first.length, room: { surface: half(surface.length), journal: half(first.length) } },
  }
}

/** The shaft at its middle sizes, for the stage to build everything around. */
export function shaftPlan(part: Part, featureId: string, touch: ShaftPlan['touch']): ShaftPlan {
  const { first, surface, lengths } = shaftParts(part, featureId)
  const [mid, end] = [middle(lengths.surface) / 2, middle(lengths.journal)]
  return { ends: [-mid - end, -mid, mid, mid + end], journal: first.size.max, reference: surface.size.max, touch }
}

/** A length the drawing allows, from its share. */
export const lengthOf = (limits: SizeLimits, share: number): number => limits.min + share * (limits.max - limits.min)
