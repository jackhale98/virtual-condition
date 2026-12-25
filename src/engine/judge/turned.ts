import type { FimLimit, Section, TurnedSurface, Vec2 } from '../model/types'
import { EPSILON } from './conform'

export type RunoutFrame = { kind: 'circular' | 'total'; value: number }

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

/** How much further the indicator moves than a frame allows, for the frame that is missed by the most. Negative when all are met. */
export const runoutMiss = (frames: readonly RunoutFrame[], sections: readonly Section[]): number =>
  Math.max(...frames.map(({ kind, value }) => indicatorMovement(sections, kind === 'circular' ? 'any-one-section' : 'whole-surface') - value))

/** Would inspection accept this surface? `slack` is only there for rounding. */
export function inspectTurned(feature: TurnedSurface, frames: readonly RunoutFrame[], sections: readonly Section[], slack = EPSILON): boolean {
  const { min, max } = feature.size
  if (sections.some((s) => s.size < min - slack || s.size > max + slack)) return false
  return runoutMiss(frames, sections) <= slack
}

/**
 * Circular runout holds each section by itself, so the radius may still change along the part by half
 * the size tolerance. Total runout holds the whole surface at once.
 */
export function fimClosedForm(feature: TurnedSurface, frames: readonly RunoutFrame[], { over, limit }: FimLimit): number {
  const taper = (feature.size.max - feature.size.min) / 2
  const worst = Math.min(...frames.map(({ kind, value }) =>
    kind === 'circular' && over === 'whole-surface' ? value + taper : value))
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
export function searchFim(feature: TurnedSurface, frames: readonly RunoutFrame[], { over, limit }: FimLimit): WorstFim {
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
