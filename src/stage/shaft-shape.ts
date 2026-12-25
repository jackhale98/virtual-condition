import type { IndicatorReading, Section, Vec2 } from '../engine'

/** How long the three parts of the shaft are and how large, before any error. Its middle is at 0. */
export type ShaftPlan = {
  /** From the left end of the left journal to the right end of the right one. */
  ends: readonly [number, number, number, number]
  journal: number
  /** The largest the player's surface may be, on diameter. Everything on it is drawn from this size. */
  reference: number
  /** What the surface turns against: a straight blade along all of it, or a seal lip around one ring. */
  touch: 'blade' | 'lip'
}

/** A length of the shaft as drawn. `from` and `to` are its two ends, each with a radius and how far its center is off the axis. At the start of a turn the first number of an offset points up. */
export type Piece = { u: readonly [number, number]; radius: readonly [number, number]; center: readonly [Vec2, Vec2] }

/** Two circles about one center, that a ring of the surface must stay between. As drawn, with the center sideways and up. */
export type Ring = { u: number; inner: number; outer: number; center: Vec2 }

export type ShaftShape = ReturnType<typeof shaftShape>

/** Turns a point of the shaft about its axis. At 0, the first number of an offset points up. */
export const turned = ([off, side]: Vec2, turn: number): Vec2 => [off * Math.sin(turn) + side * Math.cos(turn), off * Math.cos(turn) - side * Math.sin(turn)]

/**
 * Real errors are too small to see, so as everywhere on the stage
 *
 *   shown = reference + factor × (actual − reference)
 *
 * Radius and offset share one factor. The furthest and the nearest point of a ring are then magnified exactly
 * like the indicator would read them, and so are the two circles they must stay between.
 */
export function shaftShape(plan: ShaftPlan, factor: number) {
  const [, from, to] = plan.ends
  const about = plan.reference / 2
  /** Where a point this far from the axis is drawn. */
  const reach = (actual: number) => about + factor * (actual - about)
  const along = (share: number) => from + (to - from) * share

  /** The surface between the journals, from evenly spaced sections. `off` moves its two ends, as drawn. */
  const surface = (sections: readonly Section[], off: readonly [Vec2, Vec2] = [[0, 0], [0, 0]], end = to): Piece[] => {
    const last = sections.length - 1
    const at = (i: number) => {
      const { size, offset } = sections[i] as Section
      const share = i / last
      const [dx, dy] = [0, 1].map((k) => off[0][k as 0 | 1] * (1 - share) + off[1][k as 0 | 1] * share) as [number, number]
      return { u: from + (end - from) * share, radius: reach(size / 2), center: [factor * offset[0] + dx, factor * offset[1] + dy] as Vec2 }
    }
    return Array.from({ length: last }, (_, i): Piece => {
      const [a, b] = [at(i), at(i + 1)]
      return { u: [a.u, b.u], radius: [a.radius, b.radius], center: [a.center, b.center] }
    })
  }

  /** The two journals, true to the axis unless they are given an error of their own. `radius` and `off` are as drawn. */
  const journals = (radius = plan.journal / 2, off = 0, ends: ShaftPlan['ends'] = plan.ends): Piece[] =>
    [[ends[0], ends[1]], [ends[2], ends[3]]].map(([a, b], i): Piece => {
      const center: Vec2 = [i ? -off : off, 0]
      return { u: [a as number, b as number], radius: [radius, radius], center: [center, center] }
    })

  return { plan, factor, reach, along, surface, journals }
}

/** The section at a share of the way along, between the two nearest that are given. */
export function sectionAt(sections: readonly Section[], share: number): Section {
  const at = Math.max(0, Math.min(1, share)) * (sections.length - 1)
  const i = Math.min(sections.length - 2, Math.floor(at))
  const [a, b] = [sections[i], sections[i + 1]]
  if (!a || !b) throw new Error('A surface needs at least two sections')
  const mix = (x: number, y: number) => x + (y - x) * (at - i)
  return { size: mix(a.size, b.size), offset: [mix(a.offset[0], b.offset[0]), mix(a.offset[1], b.offset[1])] }
}

/** The furthest and the nearest that some sections get to the axis, in mm. An indicator moves between the two. */
export function extremes(sections: readonly Section[]): { high: number; low: number } {
  const all = sections.map(({ size, offset }) => ({ size, off: Math.hypot(...offset) }))
  return { high: Math.max(...all.map((s) => s.size / 2 + s.off)), low: Math.min(...all.map((s) => s.size / 2 - s.off)) }
}

/** What the needle counts from at one place along a surface, as a distance from the axis in mm. */
export function zeroOf(over: IndicatorReading['over'], sections: readonly Section[], share: number, turn: number): number {
  if (over === 'whole-surface') return extremes(sections).low
  const own = sectionAt(sections, share)
  if (over === 'any-one-section') return extremes([own]).low
  // About its own axis only the radius counts, so how high that axis is here is left out.
  return turned(own.offset, turn)[1] + Math.min(...sections.map((s) => s.size / 2))
}

/** How high a ring reaches straight above the axis. That is where an indicator or a blade touches it. Its center is as drawn, sideways and up. */
export function topOf({ radius, center: [side, up] }: { radius: number; center: Vec2 }): number {
  return up + Math.sqrt(Math.max(0, radius * radius - side * side))
}

const FACTORS = [100, 50, 20, 10, 5, 2, 1]
/** The largest factor at which a surface that moves and tapers this much, in mm, still looks like the same shaft. */
export const shaftFactor = (movement: number, room = 7.5): number => FACTORS.find((k) => k * movement <= room + 1e-9) ?? 1
