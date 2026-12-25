import type { Vec2 } from '../model/types'

/** Exactly zero clearance counts as a fit. This only absorbs rounding in the arithmetic, in mm. */
export const EPSILON = 1e-6

export type Fit = {
  /** Smallest achievable overlap on radius, in mm. Zero or less means everything fits. */
  value: number
  /** Movement of the first part that achieves it. Rotation is in radians, about the origin. */
  x: number
  y: number
  rotation: number
}

/**
 * Finds the small sliding and turning movement of one part that best lines up a pattern:
 *
 *   minimise over (x, y, rotation) of   max_i ( |offset_i + movement at point_i| − clearance_i )
 *
 * The problem is convex. It is solved with Newton steps on a smoothed maximum, sharpening the
 * smoothing each round. Rotations are treated as small, which holds for tolerance-sized movements.
 *
 * `slides` is for a part that something else stops from sliding any further than that, whatever is in its way. A wall that
 * is only felt close by keeps the movement inside it, and is felt later with every round.
 */
export function bestFit(points: readonly Vec2[], offsets: readonly Vec2[], clearances: readonly number[], slides?: number): Fit {
  const reach = slides === undefined ? Infinity : Math.max(slides, 1e-9)
  const walled = reach < Infinity
  const n = points.length
  // Rotation is solved as arc length at the pattern radius, so all three unknowns are in mm.
  let radius = 0
  for (const [px, py] of points) radius = Math.max(radius, Math.hypot(px, py))
  if (radius === 0) radius = 1

  const ex = new Float64Array(n)
  const ey = new Float64Array(n)
  const clearance = Float64Array.from(clearances)
  const turnX = new Float64Array(n)
  const turnY = new Float64Array(n)
  let largest = 1e-3
  points.forEach(([px, py], i) => {
    const [ox, oy] = offsets[i] as Vec2
    ex[i] = ox
    ey[i] = oy
    turnX[i] = -py / radius
    turnY[i] = px / radius
    largest = Math.max(largest, Math.hypot(ox, oy))
  })

  const exact = (x: number, y: number, q: number) => {
    let worst = -Infinity
    for (let i = 0; i < n; i++) {
      worst = Math.max(worst, Math.hypot(ex[i]! + x + q * turnX[i]!, ey[i]! + y + q * turnY[i]!) - clearance[i]!)
    }
    return worst
  }

  const overlap = new Float64Array(n)
  const smoothed = (x: number, y: number, q: number, mu: number) => {
    const left = walled ? 1 - (x * x + y * y) / (reach * reach) : 1
    if (left <= 0) return Infinity
    let worst = -Infinity
    for (let i = 0; i < n; i++) {
      const a = ex[i]! + x + q * turnX[i]!
      const b = ey[i]! + y + q * turnY[i]!
      overlap[i] = Math.sqrt(a * a + b * b + mu * mu) - clearance[i]!
      worst = Math.max(worst, overlap[i]!)
    }
    let sum = 0
    for (let i = 0; i < n; i++) sum += Math.exp((overlap[i]! - worst) / mu)
    return worst + mu * Math.log(sum) - (walled ? mu * Math.log(left) : 0)
  }

  let x = 0
  let y = 0
  let q = 0
  let best = { value: exact(0, 0, 0), x: 0, y: 0, q: 0 }

  const ux = new Float64Array(n)
  const uy = new Float64Array(n)
  const length = new Float64Array(n)
  const weight = new Float64Array(n)

  // How far it stays from a wall adds to what the smoothing leaves, so that goes on for longer.
  const finest = walled ? 1e-8 : 1e-6
  for (let mu = largest; mu > finest; mu *= 0.25) {
    for (let step = 0; step < 25; step++) {
      let worst = -Infinity
      for (let i = 0; i < n; i++) {
        const a = ex[i]! + x + q * turnX[i]!
        const b = ey[i]! + y + q * turnY[i]!
        length[i] = Math.sqrt(a * a + b * b + mu * mu)
        ux[i] = a / length[i]!
        uy[i] = b / length[i]!
        overlap[i] = length[i]! - clearance[i]!
        worst = Math.max(worst, overlap[i]!)
      }
      let total = 0
      for (let i = 0; i < n; i++) {
        weight[i] = Math.exp((overlap[i]! - worst) / mu)
        total += weight[i]!
      }

      let g0 = 0, g1 = 0, g2 = 0
      let h00 = 0, h01 = 0, h02 = 0, h11 = 0, h12 = 0, h22 = 0
      for (let i = 0; i < n; i++) {
        const w = weight[i]! / total
        const a = ux[i]!
        const b = uy[i]!
        const c = a * turnX[i]! + b * turnY[i]!
        const bend = 1 / length[i]!
        const sharp = 1 / mu - bend
        g0 += w * a
        g1 += w * b
        g2 += w * c
        h00 += w * (bend + a * a * sharp)
        h01 += w * (a * b * sharp)
        h02 += w * (turnX[i]! * bend + a * c * sharp)
        h11 += w * (bend + b * b * sharp)
        h12 += w * (turnY[i]! * bend + b * c * sharp)
        h22 += w * ((turnX[i]! ** 2 + turnY[i]! ** 2) * bend + c * c * sharp)
      }
      const ridge = 1e-7 / mu
      h00 += ridge - (g0 * g0) / mu
      h11 += ridge - (g1 * g1) / mu
      h22 += ridge - (g2 * g2) / mu
      h01 -= (g0 * g1) / mu
      h02 -= (g0 * g2) / mu
      h12 -= (g1 * g2) / mu
      if (walled) {
        const near = 2 / (reach * reach - x * x - y * y)
        g0 += mu * near * x
        g1 += mu * near * y
        h00 += mu * near * (1 + near * x * x)
        h01 += mu * near * near * x * y
        h11 += mu * near * (1 + near * y * y)
      }

      // Cholesky solve of the symmetric 3 × 3 system.
      const l00 = Math.sqrt(h00)
      const l10 = h01 / l00
      const l20 = h02 / l00
      const l11 = Math.sqrt(h11 - l10 * l10)
      const l21 = (h12 - l20 * l10) / l11
      const l22 = Math.sqrt(h22 - l20 * l20 - l21 * l21)
      const z0 = g0 / l00
      const z1 = (g1 - l10 * z0) / l11
      const z2 = (g2 - l20 * z0 - l21 * z1) / l22
      const s2 = z2 / l22
      const s1 = (z1 - l21 * s2) / l11
      const s0 = (z0 - l10 * s1 - l20 * s2) / l00

      const decrease = g0 * s0 + g1 * s1 + g2 * s2
      if (!(decrease > 1e-4 * mu)) break

      const before = smoothed(x, y, q, mu)
      let scale = 1
      let accepted = false
      for (let tries = 0; tries < 25; tries++) {
        if (smoothed(x - scale * s0, y - scale * s1, q - scale * s2, mu) <= before - 1e-4 * scale * decrease) {
          accepted = true
          break
        }
        scale *= 0.5
      }
      if (!accepted) break
      x -= scale * s0
      y -= scale * s1
      q -= scale * s2
      const value = exact(x, y, q)
      if (value < best.value) best = { value, x, y, q }
    }
  }
  // Right against the wall is as far as it goes, and the steps stop a hair short of that.
  const far = Math.hypot(best.x, best.y)
  if (walled && far > 0) {
    const [atX, atY] = [(best.x * reach) / far, (best.y * reach) / far]
    const value = exact(atX, atY, best.q)
    if (value < best.value) best = { value, x: atX, y: atY, q: best.q }
  }
  return { value: best.value, x: best.x, y: best.y, rotation: best.q / radius }
}

/**
 * The same answer as `bestFit(...).value <= EPSILON`, found early for the many parts that clearly fit
 * or clearly do not. Judging one drawing asks this thousands of times.
 */
export function fits(points: readonly Vec2[], offsets: readonly Vec2[], clearances: readonly number[]): boolean {
  const n = points.length
  const within = (x: number, y: number) =>
    offsets.every(([ox, oy], i) => Math.hypot(ox + x, oy + y) <= (clearances[i] as number) + EPSILON)
  if (within(0, 0)) return true
  const mean = (k: 0 | 1) => offsets.reduce((sum, o) => sum + o[k], 0) / n
  if (within(-mean(0), -mean(1))) return true

  // Sliding and turning cannot change how far apart two points are along the line between them, so any
  // error in that distance has to go into the two clearances.
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const [[ax, ay], [bx, by]] = [points[i] as Vec2, points[j] as Vec2]
      const [[aox, aoy], [box, boy]] = [offsets[i] as Vec2, offsets[j] as Vec2]
      const apart = Math.hypot(ax - bx, ay - by)
      const error = apart === 0
        ? Math.hypot(aox - box, aoy - boy)
        : Math.abs((aox - box) * (ax - bx) + (aoy - boy) * (ay - by)) / apart
      // Slightly past the limit, so that anything near it is left to the full fit.
      if (error > (clearances[i] as number) + (clearances[j] as number) + 2.1 * EPSILON) return false
    }
  }
  return bestFit(points, offsets, clearances).value <= EPSILON
}
