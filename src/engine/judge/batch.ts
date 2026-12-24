import type { BatchSpec, Feature, FeatureState, SizeLimits, Vec2 } from '../model/types'
import { bell, createRandom } from './random'
import { plateLike } from './slab'

const SECTIONS = 5

/** Simulated parts for the score. The same seed always gives the same parts. */
export function makeBatch(spec: BatchSpec, feature: Feature): FeatureState[] {
  const random = createRandom(spec.seed)
  const between = ({ min, max }: SizeLimits) => min + (max - min) * random()
  const scatter = (spread: number): Vec2 => [bell(random) * spread, bell(random) * spread]

  const make = (): FeatureState => {
    if (spec.kind === 'cylinders' && feature.kind === 'cylinders') {
      // Holes in one part share a size, as they would from one drill.
      const size = between(spec.size)
      return {
        kind: 'cylinders',
        cylinders: feature.centers.map(() => {
          const [x, y] = scatter(spec.locationSpread)
          const [tx, ty] = scatter(spec.tiltSpread)
          return { size, ends: [[x + tx, y + ty], [x - tx, y - ty]] }
        }),
      }
    }
    if (spec.kind === 'pin' && feature.kind === 'cylinders' && feature.centers.length === 1) {
      const [tx, ty] = scatter(spec.leanSpread)
      return { kind: 'cylinders', cylinders: [{ size: between(spec.size), ends: [[tx, ty], [-tx, -ty]], bow: Math.abs(bell(random)) * spec.bendSpread }] }
    }
    if (spec.kind === 'edge' && feature.kind === 'edge') {
      const whole = spec.offsetMean + bell(random) * spec.offsetSpread
      return { kind: 'edge', offsets: feature.stations.map(() => whole + bell(random) * spec.waviness) }
    }
    if (spec.kind === 'turned' && feature.kind === 'turned') {
      const size = between(spec.size)
      const taper = bell(random) * spec.taperSpread
      const [a, b] = [scatter(spec.eccentricSpread), scatter(spec.eccentricSpread)]
      return {
        kind: 'turned',
        sections: Array.from({ length: SECTIONS }, (_, i) => {
          const t = i / (SECTIONS - 1)
          return { size: size + taper * (t - 0.5), offset: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }
        }),
      }
    }
    if (spec.kind === 'slab' && feature.kind === 'slab') {
      return { kind: 'slab', ...plateLike(feature, { size: between(spec.size), bow: bell(random) * spec.bendSpread, tilt: bell(random) * spec.tiltSpread }) }
    }
    throw new Error(`The batch is for ${spec.kind} but the player controls a ${feature.kind} feature`)
  }
  return Array.from({ length: spec.count }, make)
}
