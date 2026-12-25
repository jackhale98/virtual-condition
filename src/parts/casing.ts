import type { Vec2 } from '../engine'

/*
 * A housing turned about an axis that lies along the view, as it is drawn. The sheet of a machine and the bench both
 * start from this. It says nothing about what may be off, only where every surface is.
 */

/** A point of an outline: how far along the axis, how far out, and how far the middle of its circle is off the axis: toward the viewer, and up. */
export type Turn = { u: number; r: number; off?: Vec2 }
/**
 * A channel that winds once around the axis and grows. It starts at the top, goes away from the viewer and down, comes back
 * up in front and leaves there as a straight pipe that ends `out` above the axis. `low` is the side of it that stays where
 * it is along the axis, and it grows from there to the right, or to the left with a `way` of -1. `inside` is how far out it
 * starts, and `size` its radius at the top and at the bottom.
 */
export type Winds = { low: number; way?: 1 | -1; inside: number; size: Vec2; wall: number; out: number }
/** Both outlines run from left to right, between the same two ends. */
export type Casing = { outside: readonly Turn[]; inside: readonly Turn[]; scroll?: Winds | undefined }

const TURN = 2 * Math.PI
/** Where the channel leaves, and how far before the top it starts, both as an angle from the top and away from the viewer. */
const [LEAVES, BEFORE] = [1.5 * Math.PI, 0.4 * Math.PI] as const

/** The channel at this angle from the top, or nothing where there is none: its radius, and the middle of it along the axis and out. */
export function windAt({ low, way = 1, inside, size: [top, bottom] }: Winds, angle: number): { u: number; r: number; size: number } | undefined {
  const round = ((angle % TURN) + TURN) % TURN
  if (round > LEAVES + 1e-9 && round < TURN - BEFORE) return undefined
  const size = top + ((bottom - top) * (round > LEAVES + 1e-9 ? round - TURN : round)) / Math.PI
  return { u: low + way * size, r: inside + size, size }
}
export const [WIND_FROM, WIND_TO] = [-BEFORE, LEAVES] as const

const ring = ([x, y]: Vec2, radius: number, steps = 72): Vec2[] => Array.from({ length: steps }, (_, i) => { const a = (i / steps) * TURN; return [x + radius * Math.cos(a), y + radius * Math.sin(a)] })

/** What the upright plane through the axis shows: all that is solid, joined, and what is open and taken out of that. Across and up, with the axis at 0. */
export function cutFaces({ outside, inside, scroll }: Casing): { solid: Vec2[][]; open: Vec2[][] } {
  const line = (list: readonly Turn[], way: 1 | -1) => list.map(({ u, r, off = [0, 0] }): Vec2 => [u, off[1] + way * r])
  const channels = scroll ? ([0, Math.PI] as const).flatMap((angle, i) => { const at = windAt(scroll, angle); return at ? [{ at: [at.u, i ? -at.r : at.r] as Vec2, size: at.size }] : [] }) : []
  const hollow = inside.some(({ r }) => r > 1e-6)
  return {
    solid: [...([1, -1] as const).map((way) => [...line(outside, way), ...line(inside, way).reverse()]), ...channels.map(({ at, size }) => ring(at, size + (scroll?.wall ?? 0)))],
    open: [...channels.map(({ at, size }) => ring(at, size)), ...(hollow ? [[...line(inside, 1), ...line(inside, -1).reverse()]] : [])],
  }
}

type Edge = readonly [Vec2, Vec2]
const across = ([a, b]: Edge, z: number) => a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1])

/** All that is solid and not open, as pieces with four corners each: across and up. */
export function filled(solid: readonly (readonly Vec2[])[], open: readonly (readonly Vec2[])[]): (readonly [Vec2, Vec2, Vec2, Vec2])[] {
  const edgesOf = (shape: readonly Vec2[]) => shape.flatMap((a, i): Edge[] => { const b = shape[(i + 1) % shape.length] as Vec2; return Math.abs(a[1] - b[1]) < 1e-9 ? [] : [[a, b]] })
  const [within, without] = [solid.map(edgesOf), open.map(edgesOf)]
  const levels = [...new Set([...solid, ...open].flat().map((p) => Math.round(p[1] * 1e6) / 1e6))].sort((a, b) => a - b)
  type Span = readonly [Edge, Edge]
  return levels.slice(1).flatMap((z1, i) => {
    const z0 = levels[i] as number
    const z = (z0 + z1) / 2
    const spans = (edges: readonly Edge[]): Span[] => {
      const met = edges.filter(([a, b]) => (a[1] <= z) !== (b[1] <= z)).sort((a, b) => across(a, z) - across(b, z))
      return met.flatMap((e, n): Span[] => { const next = met[n + 1]; return n % 2 || !next ? [] : [[e, next]] })
    }
    const at = (e: Edge) => across(e, z)
    const joined = within.flatMap(spans).sort((a, b) => at(a[0]) - at(b[0])).reduce<Span[]>((list, span) => {
      const last = list.at(-1)
      if (!last || at(span[0]) > at(last[1])) return [...list, span]
      return at(span[1]) > at(last[1]) ? [...list.slice(0, -1), [last[0], span[1]]] : list
    }, [])
    const left = without.flatMap(spans).reduce<Span[]>((list, [a, b]) => list.flatMap(([c, d]): Span[] => (at(b) <= at(c) || at(a) >= at(d) ? [[c, d]] : [...(at(a) > at(c) ? [[c, a] as const] : []), ...(at(b) < at(d) ? [[b, d] as const] : [])])), joined)
    return left.map(([a, b]) => [[across(a, z0), z0], [across(b, z0), z0], [across(b, z1), z1], [across(a, z1), z1]] as const)
  })
}
