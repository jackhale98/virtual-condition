import { zoneDiameter } from '../bounds/bounds'
import type { CylinderState, SizeLimits, Vec2 } from '../model/types'
import { type LocatedBore, positionOf, pushed } from './bore'
import { conforms } from './conform'

/** One bore that something shines along. `depth` is how long the bore is, and `distance` how far the mark is, both from the face that the part stands on. */
export type Aimed = LocatedBore & { depth: SizeLimits; distance: number }
/** `miss` is how far from the mark the beam lands, and `start` how much of that is where it leaves the bore. */
export type WorstAim = { margin: number; state: CylinderState; depth: number; miss: number; start: number; distance: number; limit: number }

/** Where a beam along this axis lands, against the mark. The first end of the axis is the far one, where the beam leaves. */
export function missOf({ ends: [top, bottom] }: CylinderState, depth: number, distance: number): Vec2 {
  const at = (k: 0 | 1) => bottom[k] + ((top[k] - bottom[k]) * distance) / depth
  return [at(0), at(1)]
}

/**
 * The beam leaves at one edge of its position zone, leaning straight on outward by as much as the tighter of the two
 * frames lets it over the length of the bore. The shortest bore leans the most for that.
 */
export function aimClosedForm(bore: Aimed, limit: number): number {
  const { feature, frames, depth, distance } = bore
  const place = positionOf(bore)
  const square = frames.find((f) => f.characteristic === 'perpendicularity')?.segment
  const { min, max } = feature.size
  const zones = (size: number) => { const zone = zoneDiameter(feature, place, size); return { zone, lean: square ? Math.min(zone, zoneDiameter(feature, square, size)) : zone } }
  const miss = (size: number) => { const { zone, lean } = zones(size); return zone / 2 + (lean * (distance - depth.min)) / depth.min }
  return limit - Math.max(miss(min), miss(max), ...crossing(min, max, (s) => zoneDiameter(feature, place, s) - (square ? zoneDiameter(feature, square, s) : 0)).map(miss))
}

/** The size at which one zone overtakes the other, where one grows as the other shrinks. Both change evenly with the size. */
function crossing(min: number, max: number, apart: (size: number) => number): number[] {
  const [a, b] = [apart(min), apart(max)]
  return a * b < 0 ? [min + ((max - min) * a) / (a - b)] : []
}

/** Every way is as bad as any other. The first one tried is the one that gets shown. */
const [SIZES, WAYS, FIRST] = [5, 3, Math.PI]

/** Whatever inspection lets pass for rounding would be hundreds of times larger where the beam lands, so here it lets nothing pass. */
const EXACT = 0

/** Pushes the axis as far as inspection lets it, then leans it as far as inspection lets it, for several sizes. It knows nothing of the formula above. */
export function searchAim(bore: Aimed, limit: number): WorstAim {
  const { feature, frames, depth, distance } = bore
  positionOf(bore)
  const { min, max } = feature.size
  const at = (size: number, way: number, share: number): WorstAim => {
    const end = pushed(bore, size, way, EXACT)
    const top: Vec2 = [end[0] * share, end[1] * share]
    const leaning = (lean: number): CylinderState => ({ size, ends: [top, [top[0] - lean * Math.cos(way), top[1] - lean * Math.sin(way)]] })
    const passes = (lean: number) => conforms(feature, frames, [leaning(lean)], EXACT)
    let [low, high] = [0, 1]
    while (passes(high)) high *= 2
    for (let i = 0; i < 40; i++) {
      const middle = (low + high) / 2
      if (passes(middle)) low = middle
      else high = middle
    }
    const state = leaning(low)
    const miss = Math.hypot(...missOf(state, depth.min, distance))
    return { margin: limit - miss, state, depth: depth.min, miss, start: Math.hypot(...top), distance, limit }
  }
  const worst = (all: readonly WorstAim[]) => all.reduce((a, b) => (b.margin < a.margin - 1e-9 ? b : a))
  const over = (size: number) => worst(Array.from({ length: WAYS }, (_, w) => FIRST + (w / WAYS) * 2 * Math.PI).flatMap((way) => [1, 0.5].map((share) => at(size, way, share))))
  const step = (max - min) / (SIZES - 1)
  const sizes = Array.from({ length: SIZES }, (_, i) => (i === SIZES - 1 ? max : min + step * i))
  const found = sizes.map(over)
  const best = worst(found)
  // The worst size can be in between, where one bonus grows as the other shrinks.
  let [low, high] = [Math.max(min, best.state.size - step), Math.min(max, best.state.size + step)]
  for (let i = 0; i < 60 && high - low > 1e-10; i++) {
    const [a, b] = [low + (high - low) / 3, high - (high - low) / 3]
    if (at(a, FIRST, 1).margin < at(b, FIRST, 1).margin) high = b
    else low = a
  }
  return worst([...found, at((low + high) / 2, FIRST, 1)])
}
