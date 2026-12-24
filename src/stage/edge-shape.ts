import type { Edge, EdgeState, Vec2 } from '../engine'

/** One point along the true profile: where it is, which way is out, and which station it lies at or between. */
export type Along = { at: Vec2; out: Vec2; station: number }

/** How far each side that sits against a stop has moved away from it, at one height. In mm on the stage. */
export type Sides = { long: number; end: number }

/** Moves a whole edge without changing its form. In mm on the stage, turning about the middle of the plate. */
export type Drift = { x: number; y: number; turn: number }

const unit = ([x, y]: Vec2): Vec2 => {
  const d = Math.hypot(x, y) || 1
  return [x / d, y / d]
}

/** Steps along the profile, close enough together that a ripple looks smooth. */
export function traceEdge(stations: readonly Vec2[], spacing = 2): Along[] {
  const sides = stations.slice(1).map((b, i) => {
    const a = stations[i] as Vec2
    return { length: Math.hypot(b[0] - a[0], b[1] - a[1]), out: unit([b[1] - a[1], a[0] - b[0]]) }
  })
  const outAt = (i: number): Vec2 => {
    const [before, after] = [sides[i - 1] ?? sides[i], sides[i] ?? sides[i - 1]]
    if (!before || !after) throw new Error('An edge needs at least two stations')
    return unit([before.out[0] + after.out[0], before.out[1] + after.out[1]])
  }
  return stations.flatMap((a, i) => {
    const [side, b] = [sides[i], stations[i + 1]]
    if (!side || !b) return [{ at: a, out: outAt(i), station: i }]
    const steps = Math.max(1, Math.round(side.length / spacing))
    const [from, to] = [outAt(i), outAt(i + 1)]
    return Array.from({ length: steps }, (_, n): Along => {
      const u = n / steps
      return { at: [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u], out: unit([from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u]), station: i + u }
    })
  })
}

/** The distance off the true profile between two stations, joined by a smooth curve that never goes past either. */
export function offsetAt(state: EdgeState, station: number): number {
  const i = Math.min(state.length - 1, Math.floor(station))
  const [a, b] = [state[i] ?? 0, state[i + 1] ?? state[i] ?? 0]
  const u = station - i
  return a + (b - a) * u * u * (3 - 2 * u)
}

/** Where the line through two points reaches a value in one direction: 0 for x, 1 for y. */
function reach(a: Vec2, b: Vec2, way: 0 | 1, to: number): Vec2 {
  const u = (to - a[way]) / (b[way] - a[way] || 1)
  return way ? [a[0] + (b[0] - a[0]) * u, to] : [to, a[1] + (b[1] - a[1]) * u]
}

/** The same path with this many points, evenly spaced. */
function respaced(path: readonly Vec2[], count: number): Vec2[] {
  const at = [0]
  path.slice(1).forEach(([x, y], i) => { const [px, py] = path[i] as Vec2; at.push((at[i] as number) + Math.hypot(x - px, y - py)) })
  const whole = at.at(-1) as number
  let i = 0
  return Array.from({ length: count }, (_, n): Vec2 => {
    if (n === count - 1) return path.at(-1) as Vec2
    const s = (whole * n) / (count - 1)
    while (i < path.length - 2 && (at[i + 1] as number) <= s) i++
    const [a, b] = [path[i], path[i + 1]] as [Vec2, Vec2]
    const u = (s - (at[i] as number)) / ((at[i + 1] as number) - (at[i] as number) || 1)
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
  })
}

/** Leaves out whatever would be inside a stop, at the same places on every line. */
export function clearOfStops(lines: readonly (readonly Vec2[])[]): Vec2[][] {
  const clear = (i: number) => lines.every((line) => (line[i] as Vec2).every((d) => d > -0.01))
  return lines.map((line) => line.filter((_, i) => clear(i)))
}

export type EdgeShape = ReturnType<typeof edgeShape>

/**
 * Turns distances off the true profile into outlines on the stage. The plate is turned so that its free
 * corner faces the viewer and its two stops stand behind it. Every edge is drawn from the same true
 * profile with the same factor, so a step between two edges is magnified exactly like the edges.
 */
export function edgeShape({ stations }: Edge, factor: number) {
  const along = traceEdge(stations)
  const [first, last] = [stations[0], stations.at(-1)]
  if (!first || !last) throw new Error('An edge needs at least two stations')
  const size: Vec2 = [first[0], last[1]]
  const [cx, cy] = [size[0] / 2, size[1] / 2]
  const toStage = ([x, y]: Vec2): Vec2 => [y - cy, cx - x]
  const none: Drift = { x: 0, y: 0, turn: 0 }

  /** The edge itself in the plate's own directions, with every distance off the profile magnified. */
  const line = (off: (station: number) => number, { x, y, turn }: Drift = none): Vec2[] =>
    along.map(({ at, out, station }) => {
      const d = factor * off(station)
      const p: Vec2 = [at[0] + out[0] * d, at[1] + out[1] * d]
      return [p[0] + x - turn * (p[1] - cy), p[1] + y + turn * (p[0] - cx)]
    })

  /**
   * The whole plate: the edge, and the corner between the two sides on the stops. An edge that falls short of
   * a stop is carried on until it meets it, and one that wandered into a stop is cut off there. The number of
   * points stays the same, so that the top and the underside of a leaning edge can be joined.
   */
  const outline = (edge: readonly Vec2[], { long, end }: Sides = { long: 0, end: 0 }): Vec2[] => {
    const half = Math.floor(edge.length / 2)
    const from = Math.max(0, edge.slice(0, half).map(([, y]) => y < long).lastIndexOf(true))
    const past = edge.slice(half).findIndex(([x]) => x < end)
    const to = past < 0 ? edge.length - 1 : half + past
    const [a, b, y, z] = [edge[from], edge[from + 1], edge[to - 1], edge[to]]
    if (!a || !b || !y || !z) throw new Error('An edge needs at least two points')
    const whole = [reach(a, b, 1, long), ...edge.slice(from + 1, to), reach(y, z, 0, end)]
    return [[end, long] as Vec2, ...(whole.length === edge.length ? whole : respaced(whole, edge.length))].map(toStage)
  }

  /** The strip between two edges, for a band or for an overlap. */
  const strip = (outer: readonly Vec2[], inner: readonly Vec2[]): Vec2[] => [...outer, ...[...inner].reverse()].map(toStage)

  /** Where to cut the parts open: square across the middle of the straight run at the end of the edge. */
  const run = along.flatMap(({ station }, i) => (station >= stations.length - 2 ? [i] : []))
  const cutIndex = run[Math.floor(run.length / 2)] as number
  const { at, out } = along[cutIndex] as Along
  const section = { index: cutIndex, through: toStage(at), direction: [out[1], -out[0]] as Vec2 }

  return { along, size, factor, toStage, line, outline, strip, section }
}

const FACTORS = [20, 10, 5, 2, 1]

/** The largest factor at which an edge this far off its profile, in mm, still looks like the same plate. */
export const edgeFactor = (reach: number, room = 10): number => FACTORS.find((k) => k * reach <= room + 1e-9) ?? 1
