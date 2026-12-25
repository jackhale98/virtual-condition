import type { Vec2 } from '../../engine'
import { type Casing, cutFaces } from '../casing'

/*
 * A machine made from pieces. One description gives what stands on the bench, the locked sheet of the
 * machine, how it runs, and what the shop says about it. All of it is in the usual view: `u` runs to the
 * right, `v` away from the viewer and `z` up from the bench, with the axis of the player's part at 0, 0.
 */

/** To the right, away from the viewer, and up. In mm. */
export type Place = readonly [number, number, number]

/** One solid of the machine. Its outline has to be convex, counterclockwise from above, or round. */
export type Piece = {
  /** What it moves with. */
  moves: string
  shape: readonly Vec2[] | { at: Vec2; radius: number }
  from: number
  to: number
  /** Round holes straight through it. */
  holes?: readonly { at: Vec2; radius: number }[]
  color: string
}

/**
 * A solid that lies along the view: the same section all the way from the first `u` to the second. The section is away
 * from the viewer and up. It is one outline without crossings, counterclockwise from the right end, or round, perhaps with a bore.
 */
export type Lying = { moves: string; u: Vec2; section: readonly Vec2[] | { at: Vec2; radius: number; bore?: number }; color: string }

/**
 * A solid turned about an upright axis, such as a dome. Its outline is what is to the right of that axis: how far out,
 * and how high. It is one outline without crossings, counterclockwise, and does not have to be convex, so it can be hollow.
 */
export type Turned = { moves: string; at: Vec2; outline: readonly Vec2[]; color: string }

/** A housing turned about an axis that lies along the view, at this height. It can have a channel that winds around it. */
export type Cased = { moves: string; axis: number; casing: Casing; color: string }

/**
 * A flat shape that faces the viewer, such as a flame. Its outline runs across and up, convex and counterclockwise, and
 * `v` is how far away it stands. It is never cut in two: what is nearer than the cut goes with it. It is not on the sheet.
 */
export type Flat = { moves: string; outline: readonly Vec2[]; v: number; color: string }

/** A sheet of paper that comes out of the machine, with what the player's part prints on it. */
export type Printed = {
  /** The way that it goes, away from the viewer and up, from where it is printed to where its front edge stops. */
  path: readonly Vec2[]
  /** How wide and how long the sheet is, and what stays white around the print. */
  sheet: { wide: number; long: number; margin: number }
  /** How much paper goes past in one turn, and how far the part has turned when the front edge gets to where it is printed. */
  round: number
  begins: number
  paper: string
  ink: string
}

/**
 * How it turns out: it works, the part does not go in, it goes in but not all the way to its seat, there is too much room, it
 * shakes, something gets out past the part, the part rubs, or both of these last two. A printer can print a band at every
 * turn, or get pale toward one side.
 */
export const FATES = ['works', 'tight', 'stuck', 'loose', 'shakes', 'leaks', 'rubs', 'wrecks', 'bands', 'pale'] as const
export type Fate = (typeof FATES)[number]

/** `start` is what happens before the part moves, and `run` what happens once it has. Both from 0 to 1. */
export type Now = {
  start: number
  run: number
  fate: Fate
  /** How high the top of the player's part is. */
  top?: number | undefined
  /** The same at a place across the view, for a part that is bent. */
  over?: ((u: number) => number) | undefined
  /** Of a disc: how high its face is drawn where the machine holds it, above where it stands, once it has turned this far. */
  face?: ((turn: number) => number) | undefined
  /** How thick something of this size is drawn, because errors are drawn larger than they are. */
  drawn?: ((size: number) => number) | undefined
  /** Of a pin through several parts: where it has to go down, as drawn, how many of them it gets through where it does not fit, and how far into the next one, from 0 to 1. */
  line?: { at: Vec2; through: number; deep?: number } | undefined
  /** Of something that shines: how far from the middle of its mark the beam lands, as drawn. */
  miss?: Vec2 | undefined
  /** Of a shaft, or of what is lowered onto the player's part: how high it still is above where it belongs. Whatever has been put on it is as high. */
  lift?: number | undefined
  /** Of what is lowered: how far it has been moved over, as drawn. */
  slid?: Vec2 | undefined
}

/** Where a group is, against where its pieces were drawn. `turn` is about something upright and `roll` in the picture, about its hinge. `spin` is about the axis of a part that lies along the view. All in radians. */
export type Placement = { turn?: number; roll?: number; spin?: number; shift?: Place; color?: string; gone?: boolean }

export type Moves = {
  groups: Readonly<Record<string, Placement>>
  /** Where it knocks, and how hard, from 0 to 1. */
  bangs?: readonly { at: Place; hard: number }[]
  /** Where two things that should be clear of each other are pressed together, across the view, away and up. */
  presses?: { u: Vec2; v: Vec2; z: Vec2 }
  /** The player's part: how far it is to one side of its play, from -1 to 1, and how far it has turned. */
  slide?: number
  turn?: number
  /** How far all of it has jumped up, such as on a bad road. */
  jolt?: number
  /** How far the front edge of the paper has come out, as drawn, for a machine that prints. */
  fed?: number
}

export type KitSheet = {
  /** Finishes "Drawing of". */
  about: string
  /** How much of it to draw: cut open from the front, and from above, looking down at one height. */
  front: { u: Vec2; z: Vec2 }
  above?: { v: Vec2; z: number; /** The player's part in it, as outlines, where that is not just round. */ mine?: readonly (readonly Vec2[])[] } | undefined
  /** What the player's part goes into, where the machine itself does not draw it. */
  also?: readonly (Piece | Lying | Turned | Cased)[]
  /** The player's part, as boxes in the front view: from and to across, then up. */
  mine: readonly { u: Vec2; z: Vec2 }[]
  /** What is what, in the front view, with any size of the machine itself. With `above`, in the view from above, across and then away. */
  names: readonly { text: string; at: Vec2; mine?: boolean; above?: boolean }[]
  /** Where long things are broken off, because they are drawn shorter than they are: at what height, and from where to where. */
  breaks?: readonly { z: number; u: Vec2 }[]
  /** What it needs. */
  notes: readonly string[]
}

export type Kit = {
  /** What it is called on its tab, in one word. */
  name: string
  pieces: readonly Piece[]
  /** What lies along the view, such as a pipe or the housing around a shaft. */
  lying?: readonly Lying[]
  /** What is round about something upright. Its axis is in the plane of the cut, or it is cut open on its own. */
  turned?: readonly Turned[]
  cased?: readonly Cased[]
  /**
   * For a shaft: what each of the player's surfaces runs in, by its name. A lip touches it at one ring, a sleeve goes
   * around all of it, and a roller is above all of it. `opening` is the radius, as drawn, of the sleeve or of what holds the
   * lip, or how far the roller is from the axis. `called` finishes "against the", and `fault` is what happens if that surface
   * moves too much. `uneven` is what happens instead if no ring of it does, and it is mostly its size that changes along it.
   * Where more than one surface moves too much, the machine `wrecks`.
   */
  runsIn?: Readonly<Record<string, { touch: 'lip' | 'sleeve' | 'roller'; opening: number; called: string; color: string; fault: Fate; uneven?: Fate }>>
  prints?: Printed
  flats?: readonly Flat[]
  /** What each group turns about, where that is not the axis of the player's part. */
  about?: Readonly<Record<string, Vec2>>
  /** What each group that can roll does that about, such as the needle of a gauge: across the view, and up. */
  hinges?: Readonly<Record<string, Vec2>>
  /**
   * How the player's part is drawn in it: how high its foot stands, how high the opening starts that it goes into, how
   * far above that it waits, and how long it is drawn. For a shaft, `foot` is how high its axis is. `wall` is how thick the opening's wall is, where that has no sheet.
   */
  holds: { foot: number; low: number; waits: number; long: number; wall?: number }
  /** Where it takes more than one of the same part, how high the foot of each of them stands. */
  feet?: readonly number[]
  /**
   * Where a beam from the player's part goes. The picture is broken off between two heights, because the mark is much
   * too far away to draw. Above that, whatever is off is drawn `shown` times as large. `inside` is how much room the beam
   * has across the view and in depth, for one that misses by a lot. `ring` is where it has to land, as a radius in real mm.
   * `rails` are lined up on it: at `level` they are where they belong, and `by` is how much of the miss they take on for each mm above that.
   */
  beam?: { source: { radius: number; to: number; color: string }; broken: Vec2; mark: number; shown: number; inside: { u: Vec2; v: Vec2 }; ring: number; color: string; rails?: { at: readonly Vec2[]; from: number; to: number; level: number; by: number } }
  /** How much of the bench it needs, across the view and in depth. */
  room: { wide: number; deep: number }
  /** Groups that come in from the left. The others come from the right. */
  fromLeft: readonly string[]
  /** Groups that turn with the player's part, which can also turn while the machine stands still. */
  spins?: readonly string[]
  /** The largest error the machine itself has to show, such as the room between its pads. Nothing is drawn so much larger that this would not fit. */
  reach?: number
  /** Whether it runs once the part is in, or whether the part going in is all that it does. */
  runs: 'after' | 'entering'
  moves: (now: Now) => Moves
  /** For each way it can turn out: the head of the shop's note, and one line for under the picture. */
  says: Readonly<Partial<Record<Fate, { title: string; line: string }>>>
  /** The head of the note where all is well with the machine and good parts were scrapped, if the usual one doesn't suit it. */
  wasteful?: string
  sheet: KitSheet
}

export const isRound = (shape: Piece['shape']): shape is { at: Vec2; radius: number } => 'radius' in shape

export const box = ([u0, u1]: Vec2, [v0, v1]: Vec2): Vec2[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]

/** Plates end to end along a line, such as the sides of a bucket. Each is as thick as `thick`, on the left of the way it runs. */
export function walls(line: readonly Vec2[], thick: number): Vec2[][] {
  return line.slice(1).map((b, i) => {
    const a = line[i] as Vec2
    const long = Math.hypot(b[0] - a[0], b[1] - a[1])
    const [x, y] = [(-(b[1] - a[1]) / long) * thick, ((b[0] - a[0]) / long) * thick]
    return [a, b, [b[0] + x, b[1] + y], [a[0] + x, a[1] + y]]
  })
}

/** The smallest convex outline around these points, counterclockwise. */
export function hull(points: readonly Vec2[]): Vec2[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: readonly Vec2[]) => {
    const kept: Vec2[] = []
    for (const p of list) {
      for (;;) {
        const [a, b] = [kept.at(-2), kept.at(-1)]
        if (!a || !b || (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break
        kept.pop()
      }
      kept.push(p)
    }
    return kept.slice(0, -1)
  }
  return [...half(sorted), ...half([...sorted].reverse())]
}

export const circle = ([u, v]: Vec2, radius: number, points = 48): Vec2[] =>
  Array.from({ length: points }, (_, i) => { const a = (i / points) * 2 * Math.PI; return [u + radius * Math.cos(a), v + radius * Math.sin(a)] })

const between = (value: number, from: number, to: number) => Math.min(1, Math.max(0, (value - from) / (to - from)))
/** A blow at one moment of the run: suddenly there, and gone a little later. */
export const blow = (run: number, at: number, lasts = 0.09): number => (run < at || run > at + lasts ? 0 : 1 - between(run, at, at + lasts) ** 2)
export { between }

/** The part of an outline that is at least this far to the right. */
export function rightOf(outline: readonly Vec2[], from: number): Vec2[] {
  return outline.flatMap((a, i): Vec2[] => {
    const b = outline[(i + 1) % outline.length] as Vec2
    const kept: Vec2[] = a[0] >= from ? [a] : []
    return (a[0] >= from) === (b[0] >= from) ? kept : [...kept, [from, a[1] + ((b[1] - a[1]) * (from - a[0])) / (b[0] - a[0])]]
  })
}

/** Between which heights the plane through the middle goes through something that lies along the view, from the lowest up. */
export function heights({ section }: Lying): Vec2[] {
  if ('radius' in section) {
    const { at: [v, z], radius, bore = 0 } = section
    const [out, hole] = [radius, bore].map((r) => Math.sqrt(Math.max(0, r ** 2 - v ** 2))) as [number, number]
    return out <= 0 ? [] : hole > 0 ? [[z - out, z - hole], [z + hole, z + out]] : [[z - out, z + out]]
  }
  const at = section.flatMap((a, i) => {
    const b = section[(i + 1) % section.length] as Vec2
    return (a[0] < 0) === (b[0] < 0) ? [] : [a[1] + ((b[1] - a[1]) * -a[0]) / (b[0] - a[0])]
  }).sort((a, b) => a - b)
  return at.flatMap((z, i): Vec2[] => { const top = at[i + 1]; return i % 2 || top === undefined || top - z < 1e-6 ? [] : [[z, top]] })
}

/** Where a piece is cut by the line through the middle, from left to right, in the front view. */
export function crossed({ shape, holes = [] }: Piece): Vec2[] {
  const across = (points: readonly Vec2[]): Vec2 | undefined => {
    const at = points.flatMap((a, i) => {
      const b = points[(i + 1) % points.length] as Vec2
      return (a[1] <= 0) === (b[1] <= 0) ? [] : [a[0] + ((b[0] - a[0]) * -a[1]) / (b[1] - a[1])]
    })
    return at.length < 2 ? undefined : [Math.min(...at), Math.max(...at)]
  }
  const round = ({ at: [u, v], radius }: { at: Vec2; radius: number }): Vec2 | undefined => {
    const half = Math.sqrt(Math.max(0, radius ** 2 - v ** 2))
    return half > 0 ? [u - half, u + half] : undefined
  }
  const whole = isRound(shape) ? round(shape) : across(shape)
  if (!whole) return []
  return holes.reduce((parts: Vec2[], hole) => {
    const gap = round(hole)
    return !gap ? parts : parts.flatMap(([a, b]): Vec2[] => (gap[1] <= a || gap[0] >= b ? [[a, b]] : [[a, gap[0]], [gap[1], b]])).filter(([a, b]) => b - a > 1e-6)
  }, [whole])
}

/** What the plane through the middle shows of a solid that it cuts open, as outlines across and up. */
export function sections(p: Piece | Lying | Turned | Cased): Vec2[][] {
  if ('casing' in p) return cutFaces(p.casing).solid.map((s) => s.map(([u, z]): Vec2 => [u, p.axis + z]))
  if (!('outline' in p)) return slices(p).map(({ u: [u0, u1], z: [z0, z1] }) => [[u0, z0], [u1, z0], [u1, z1], [u0, z1]])
  const { at: [u], outline } = p
  return [outline.map(([r, z]): Vec2 => [u + r, z]), outline.map(([r, z]): Vec2 => [u - r, z]).reverse()]
}

/** What is open in the middle of it, and covers whatever of the same thing is drawn there. */
export const openings = (p: Piece | Lying | Turned | Cased): Vec2[][] => ('casing' in p ? cutFaces(p.casing).open.map((s) => s.map(([u, z]): Vec2 => [u, p.axis + z])) : [])

/** Whether a place is inside an outline without crossings, or on its edge. */
export function encloses(outline: readonly Vec2[], [x, y]: Vec2): boolean {
  let inside = false
  for (const [i, [bx, by]] of outline.entries()) {
    const [ax, ay] = outline.at(i - 1) as Vec2
    const off = (bx - ax) * (y - ay) - (by - ay) * (x - ax)
    if (Math.abs(off) < 1e-6 && Math.min(ax, bx) - 1e-6 <= x && x <= Math.max(ax, bx) + 1e-6 && Math.min(ay, by) - 1e-6 <= y && y <= Math.max(ay, by) + 1e-6) return true
    if ((ay > y) !== (by > y) && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside
  }
  return inside
}

/** Where the plane through the middle cuts a solid: across, and up. */
export const slices = (p: Piece | Lying): { u: Vec2; z: Vec2 }[] => ('u' in p ? heights(p).map((z) => ({ u: p.u, z })) : crossed(p).map((u) => ({ u, z: [p.from, p.to] })))
