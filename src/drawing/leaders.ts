import type { Vec2 } from '../engine'
import type { Box } from './layout'

/** Two leaders closer than this, in pixels, are hard to tell apart. */
const NEAR = 14
/** They may be that close for this far, such as where both start from the same row. More than that reads as one line. */
const SHORT = 20

/** A point on the line for every pixel of it. */
const along = (path: readonly Vec2[]): Vec2[] => path.slice(1).flatMap((to, i) => {
  const from = path[i] ?? to
  const steps = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1])))
  return Array.from({ length: steps }, (_, n): Vec2 => [from[0] + ((to[0] - from[0]) * n) / steps, from[1] + ((to[1] - from[1]) * n) / steps])
})

/** How many pixels of one leader run right beside the other. */
export function together(a: readonly Vec2[], b: readonly Vec2[]): number {
  const [one, two] = [along(a), along(b)]
  const beside = (points: Vec2[], other: Vec2[]) => points.filter(([x, y]) => other.some(([u, v]) => Math.hypot(u - x, v - y) < NEAR)).length
  return Math.max(beside(one, two), beside(two, one))
}

/** Every pair of leaders that runs together for too long, with how far. */
export function crowded(leads: Readonly<Record<string, readonly Vec2[]>>): string[] {
  const list = Object.entries(leads)
  return list.flatMap(([a, one], i) => list.slice(i + 1).flatMap(([b, two]) => {
    const far = together(one, two)
    return far > SHORT ? [`${a} beside ${b} for ${far}`] : []
  }))
}

const crosses = (path: readonly Vec2[], box: Box) => along(path).some(([x, y]) => x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height)

/**
 * Picks a way for every leader, so that none runs beside another or through a callout.
 * The ways of a leader are in order of preference. The leaders with the fewest ways choose first,
 * and then each of them looks again, now that the others are there.
 */
export function chooseLeads(ways: Readonly<Record<string, readonly Vec2[][]>>, callouts: readonly Box[]): Record<string, Vec2[]> {
  const chosen: Record<string, Vec2[]> = {}
  const order = Object.entries(ways).sort(([, a], [, b]) => a.length - b.length)
  const blocked = new Map(order.flatMap(([, options]) => options.map((way) => [way, 1000 * callouts.filter((box) => crosses(way, box)).length] as const)))
  const choose = ([name, options]: (typeof order)[number]) => {
    const others = Object.entries(chosen).filter(([other]) => other !== name)
    let least = Infinity
    for (const way of options) {
      const cost = others.reduce((sum, [, other]) => sum + Math.max(0, together(way, other) - SHORT), blocked.get(way) ?? 0)
      if (cost < least) [least, chosen[name]] = [cost, way]
      if (cost === 0) break
    }
    return least
  }
  for (let look = 0; look < 3; look++) if (order.map(choose).every((cost) => cost === 0)) break
  return chosen
}
