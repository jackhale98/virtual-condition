import type { Vec2 } from '../engine'
import type { Box } from './layout'

/** Two leaders closer than this, in pixels, are hard to tell apart. */
const NEAR = 14
/** They may be that close for this far, such as where both start from the same row. More than that reads as one line. */
export const SHORT = 20

/** A point on the line for every pixel of it. */
const along = (path: readonly Vec2[]): Vec2[] => path.slice(1).flatMap((to, i) => {
  const from = path[i] ?? to
  const steps = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1])))
  return Array.from({ length: steps }, (_, n): Vec2 => [from[0] + ((to[0] - from[0]) * n) / steps, from[1] + ((to[1] - from[1]) * n) / steps])
})

/** How close a straight line comes to a point. */
export function passes([ax, ay]: Vec2, [bx, by]: Vec2, [x, y]: Vec2): number {
  const [dx, dy] = [bx - ax, by - ay]
  const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(ax + dx * u - x, ay + dy * u - y)
}

/** Whether a point is closer than `near` to a line. It is asked a great many times, so it makes nothing new. */
function close(line: readonly Vec2[], x: number, y: number, near: number): boolean {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1] as Vec2, line[i] as Vec2]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
    const ox = a[0] + dx * u - x
    const oy = a[1] + dy * u - y
    if (ox * ox + oy * oy < near * near) return true
  }
  return false
}

/** Every this many pixels, a leader is compared with the next one. */
const EVERY = 2
function beside(one: readonly Vec2[], other: readonly Vec2[], near: number): number {
  let far = 0
  for (let i = 1; i < one.length; i++) {
    const [from, to] = [one[i - 1] as Vec2, one[i] as Vec2]
    const long = Math.hypot(to[0] - from[0], to[1] - from[1])
    const steps = Math.max(1, Math.round(long / EVERY))
    for (let n = 0; n < steps; n++) if (close(other, from[0] + ((to[0] - from[0]) * n) / steps, from[1] + ((to[1] - from[1]) * n) / steps, near)) far += long / steps
  }
  return far
}

const reach = (path: readonly Vec2[], k: 0 | 1) => path.reduce<readonly [number, number]>(([low, high], p) => [Math.min(low, p[k]), Math.max(high, p[k])], [Infinity, -Infinity])
const apart = (a: readonly Vec2[], b: readonly Vec2[], near: number, k: 0 | 1) => {
  const [[a0, a1], [b0, b1]] = [reach(a, k), reach(b, k)]
  return a0 > b1 + near || b0 > a1 + near
}

/** How many pixels of one leader run right beside the other. */
export function together(a: readonly Vec2[], b: readonly Vec2[], near = NEAR): number {
  if (apart(a, b, near, 0) || apart(a, b, near, 1)) return 0
  return Math.max(beside(a, b, near), beside(b, a, near))
}

/** Every pair of leaders that runs together for too long, with how far. */
export function crowded(leads: Readonly<Record<string, readonly Vec2[]>>): string[] {
  const list = Object.entries(leads)
  return list.flatMap(([a, one], i) => list.slice(i + 1).flatMap(([b, two]) => {
    const far = together(one, two)
    return far > SHORT ? [`${a} beside ${b} for ${Math.round(far)}`] : []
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
