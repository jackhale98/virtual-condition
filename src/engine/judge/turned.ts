import type { FimLimit, Section, TurnedSurface, Vec2 } from '../model/types'
import { EPSILON } from './conform'

/** What one frame on a turned surface asks for. Runout is about the datum axis, and cylindricity about the surface by itself. */
export type TurnedFrame = { kind: 'circular' | 'total' | 'cylindricity'; value: number }

/**
 * Full indicator movement as the part turns about its datum axis.
 *
 * Sections are treated as round. That loses nothing at the limits: opposite points are never further
 * apart than the size limits allow, so an out-of-round section cannot reach further than a round one.
 */
export function indicatorMovement(sections: readonly Section[], over: FimLimit['over']): number {
  const reach = sections.map(({ size, offset }) => {
    const off = Math.hypot(...offset)
    return { high: size / 2 + off, low: size / 2 - off }
  })
  if (over === 'any-one-section') return Math.max(...reach.map((r) => r.high - r.low))
  return Math.max(...reach.map((r) => r.high)) - Math.min(...reach.map((r) => r.low))
}

/**
 * How far apart two sleeves around one axis have to be for the surface to fit between them, on radius and wherever that axis is.
 *
 * Every surface here has a straight axis. The sleeves do best around that one, so it comes to how much the radius
 * changes. A bent surface would need more, and nothing in the game makes one.
 */
export function outOfCylinder(sections: readonly Section[]): number {
  const [first, last] = [sections[0], sections.at(-1)]
  if (!first || !last) return 0
  const bent = sections.some(({ offset }, i) => ([0, 1] as const).some((k) => Math.abs(offset[k] - first.offset[k] - ((last.offset[k] - first.offset[k]) * i) / Math.max(1, sections.length - 1)) > 1e-9))
  if (bent) throw new Error('The cylindricity of a bent surface is not judged yet')
  const radii = sections.map((s) => s.size / 2)
  return Math.max(...radii) - Math.min(...radii)
}

/** What inspection reads when it checks a surface against a frame of this kind. */
export const readingFor = (kind: TurnedFrame['kind'], sections: readonly Section[]): number =>
  (kind === 'cylindricity' ? outOfCylinder(sections) : indicatorMovement(sections, kind === 'circular' ? 'any-one-section' : 'whole-surface'))

/** How much more inspection reads than a frame allows, for the frame that is missed by the most. Negative when all are met. */
export const turnedMiss = (frames: readonly TurnedFrame[], sections: readonly Section[]): number =>
  Math.max(...frames.map(({ kind, value }) => readingFor(kind, sections) - value))

/** Would inspection accept this surface? `slack` is only there for rounding. */
export function inspectTurned(feature: TurnedSurface, frames: readonly TurnedFrame[], sections: readonly Section[], slack = EPSILON): boolean {
  const { min, max } = feature.size
  if (sections.some((s) => s.size < min - slack || s.size > max + slack)) return false
  return turnedMiss(frames, sections) <= slack
}

/**
 * Circular runout holds each section by itself, so the radius may still change along the part by half
 * the size tolerance, or by what cylindricity allows if that is less. Total runout holds the whole surface at once.
 * Cylindricity alone ties the surface to no axis, so there is no end to how far that could move the indicator.
 */
export function fimClosedForm(feature: TurnedSurface, frames: readonly TurnedFrame[], { over, limit }: FimLimit): number {
  const taper = Math.min((feature.size.max - feature.size.min) / 2, ...frames.flatMap(({ kind, value }) => (kind === 'cylindricity' ? [value] : [])))
  const worst = Math.min(...frames.flatMap(({ kind, value }) =>
    kind === 'cylindricity' ? [] : kind === 'circular' && over === 'whole-surface' ? [value + taper] : [value]))
  return limit - worst
}

/** A legal surface that moves the indicator the most, from one end to the other. */
export type WorstFim = FimLimit & { margin: number; sections: [Section, Section] }

/**
 * Looks for the worst legal part by changing the size and offset of each end, a little at a time,
 * and keeping any change that inspection still accepts and that moves the indicator further.
 *
 * It starts from a straight part and from the steepest taper inspection accepts each way. A straight
 * start alone can stall, because with equal ends no single change moves the indicator further.
 *
 * When only one ring matters, the part it returns has its worst ring all the way along. A part inspection
 * accepts at one ring is accepted when every ring is like it, and then it does not matter where the ring is.
 */
export function searchFim(feature: TurnedSurface, frames: readonly TurnedFrame[], { over, limit }: FimLimit): WorstFim {
  if (!frames.some((f) => f.kind !== 'cylindricity')) throw new Error(`Nothing ties the ${feature.id} to an axis, so there is no worst part to look for`)
  const middle = (feature.size.min + feature.size.max) / 2
  const half = (feature.size.max - feature.size.min) / 2
  const build = ([sizeA, sizeB, offA, offB]: number[]): [Section, Section] => {
    const at = (x: number): Vec2 => [x, 0]
    return [{ size: sizeA as number, offset: at(offA as number) }, { size: sizeB as number, offset: at(-(offB as number)) }]
  }
  const accepts = (values: number[]) => inspectTurned(feature, frames, build(values))

  const steepest = (side: 1 | -1): number[] => {
    const at = (share: number) => [middle + side * share * half, middle - side * share * half, 0, 0]
    if (accepts(at(1))) return at(1)
    let [good, bad] = [0, 1]
    for (let i = 0; i < 40; i++) {
      const next = (good + bad) / 2
      if (accepts(at(next))) good = next
      else bad = next
    }
    return at(good)
  }

  const climb = (start: number[]) => {
    let values = start
    let movement = indicatorMovement(build(values), over)
    for (let step = 0.1; step > 1e-7; step /= 2) {
      for (let improved = true; improved; ) {
        improved = false
        for (let i = 0; i < 4; i++) {
          for (const change of [step, -step]) {
            const next = values.map((v, j) => (j === i ? v + change : v))
            if ((i > 1 && (next[i] as number) < 0) || !accepts(next)) continue
            const nextMovement = indicatorMovement(build(next), over)
            if (nextMovement > movement + 1e-12) {
              values = next
              movement = nextMovement
              improved = true
            }
          }
        }
      }
    }
    return { values, movement }
  }

  const best = [[middle, middle, 0, 0], steepest(1), steepest(-1)]
    .map(climb)
    .reduce((a, b) => (b.movement > a.movement ? b : a))
  const sections = build(best.values)
  const [one, other] = sections
  const ring = indicatorMovement([one], over) >= indicatorMovement([other], over) ? one : other
  return { margin: limit - best.movement, over, limit, sections: over === 'any-one-section' ? [ring, ring] : sections }
}
