import type { FimLimit, Section, Vec2 } from '../engine'
import type { Kit } from '../parts/machines/kit'
import { extremes, type Piece, type Ring, sectionAt, shaftFactor, topOf, turned } from './shaft-shape'

/** A surface of the player's: where it is along the shaft, how large it may be, and what it runs in. Along the shaft everything is as drawn, and what it needs is in real mm. */
export type RotorSurface = FimLimit & { feature: string; u: readonly [number, number]; largest: number; loosest: number; touch: 'lip' | 'sleeve' | 'roller'; opening: number; called: string }

/** A shaft with any number of lengths, as it is drawn: `scale` times its real size, with its middle at 0. */
export type RotorPlan = {
  scale: number
  steps: readonly { u: readonly [number, number]; radius: number; feature?: string }[]
  surfaces: readonly RotorSurface[]
  /** How far a surface that has no frame of its own may be off its true place, either way. */
  general: number
  letters: readonly [string, string]
  /** What all its datums make together. */
  axis: string
  machine: Kit
}

/** What the shop made: each of the player's surfaces, as sections from its left end to its right end. */
export type RotorMade = Readonly<Record<string, readonly Section[]>>
/** Where something keeps a surface, as drawn. The surface may not come nearer to the axis than `inner` where it touches at `edge`. */
export type Against = { edge: number; inner: number; high: number }

/** Half of how much of its seat a lip is shown to need. */
export const LIP = 3.5
const STILL: readonly [Vec2, Vec2] = [[0, 0], [0, 0]]

export type RotorShape = ReturnType<typeof rotorShape>

/** Real errors are too small to see, so they are drawn `factor` times as large, on a shaft that is itself drawn at `scale`. */
export function rotorShape(plan: RotorPlan, factor: number) {
  /** Where a point this far from the axis is drawn. */
  const reach = ({ largest }: RotorSurface, actual: number) => (plan.scale * largest) / 2 + factor * (actual - largest / 2)
  const along = ({ u: [a, b] }: RotorSurface, share: number) => a + (b - a) * share
  const surfaceOf = (feature: string) => {
    const found = plan.surfaces.find((s) => s.feature === feature)
    if (!found) throw new Error(`Nothing on this shaft is called ${feature}`)
    return found
  }
  /** One ring of a surface at this moment of the turn. `off` moves its two ends, as drawn. */
  const ring = (surface: RotorSurface, sections: readonly Section[], share: number, turn: number, off = STILL): { radius: number; center: Vec2 } => {
    const { size, offset } = sectionAt(sections, share)
    const at = (k: 0 | 1) => factor * offset[k] + off[0][k] * (1 - share) + off[1][k] * share
    return { radius: reach(surface, size / 2), center: turned([at(0), at(1)], turn) }
  }
  /** Every length of the shaft. A surface that is not in `made` is drawn true. Like all offsets, these are as they stand at the start of a turn, with the first number up. */
  const pieces = (made: RotorMade, off: Readonly<Record<string, readonly [Vec2, Vec2]>> = {}): Piece[] => plan.steps.flatMap(({ u, radius, feature }): Piece[] => {
    const surface = plan.surfaces.find((s) => s.feature === feature)
    const sections = feature && made[feature]
    if (!surface || !sections) return [{ u, radius: [radius, radius], center: [[0, 0], [0, 0]] }]
    const drift = off[surface.feature] ?? STILL
    const at = (i: number) => {
      const share = i / (sections.length - 1)
      const { size, offset } = sections[i] as Section
      const middle = ([0, 1] as const).map((k) => factor * offset[k] + drift[0][k] * (1 - share) + drift[1][k] * share) as [number, number]
      return { u: along(surface, share), radius: reach(surface, size / 2), center: middle }
    }
    return sections.slice(1).map((_, i): Piece => { const [a, b] = [at(i), at(i + 1)]; return { u: [a.u, b.u], radius: [a.radius, b.radius], center: [a.center, b.center] } })
  })
  /** Everything about how far a surface may be from what it runs against. */
  const against = (surface: RotorSurface, sections: readonly Section[]): Against => {
    const { high } = extremes(surface.touch !== 'lip' ? sections : [sectionAt(sections, 0.5)])
    return { edge: reach(surface, high), inner: reach(surface, high - surface.limit), high }
  }
  /** The two ends of what a surface runs against: all of it, or a little on each side of the lip. */
  const span = (surface: RotorSurface): readonly [number, number] => { const middle = along(surface, 0.5); return surface.touch !== 'lip' ? surface.u : [middle - LIP, middle + LIP] }
  const space = (surface: RotorSurface, sections: readonly Section[]): Ring[] => {
    const { edge, inner } = against(surface, sections)
    const [a, b] = span(surface)
    return (surface.touch !== 'lip' ? [0, 0.25, 0.5, 0.75, 1] : [0, 1]).map((s): Ring => ({ u: a + (b - a) * s, inner, outer: edge, center: [0, 0] }))
  }
  /**
   * Where a surface is too far from what it runs against, in the upright plane through the axis: how far along, and
   * between which heights from the axis. `both` looks under the axis as well, for a shaft that is cut open. A roller is only above it.
   */
  const short = (surface: RotorSurface, sections: readonly Section[], turn: number, both: boolean) => {
    const { inner } = against(surface, sections)
    const [a, b] = span(surface)
    const cuts = Array.from({ length: 9 }, (_, i) => a + ((b - a) * i) / 8)
    const shareOf = (u: number) => (u - surface.u[0]) / (surface.u[1] - surface.u[0])
    return cuts.slice(1).flatMap((to, i) => (both && surface.touch !== 'roller' ? [1, -1] : [1]).flatMap((way) => {
      const u = [cuts[i] as number, to] as const
      const reaches = u.map((x) => { const { radius, center: [s, z] } = ring(surface, sections, shareOf(x), turn); return topOf({ radius, center: [s, way * z] }) }) as [number, number]
      if (reaches.every((r) => r >= inner - 1e-6 * factor)) return []
      return [{ u, from: reaches.map((r) => way * Math.min(r, inner)) as [number, number], to: [way * inner, way * inner] as const }]
    }))
  }
  return { plan, factor, reach, along, surfaceOf, ring, pieces, against, span, space, short }
}

/** The largest factor at which surfaces that move this much, in mm, still fit in what they run in. */
export const rotorFactor = (movement: number): number => shaftFactor(movement, 6.6)
