import type { EdgeEnd, EdgeState, StepLimit, Vec2 } from '../engine'
import { wingAround } from '../parts/machines/wing'
import { skinAt, type SkinBody } from '../parts/skins'
import { offsetAt } from './edge-shape'
import type { Point3 } from './stage'
import { AWAY, RIGHT } from './view'

/*
 * A panel of a wing, and the wing around it, as they are drawn. Everything is described the way that the panel lies: `u`
 * back along the wing's chord from the middle of the panel, `v` along the wing and away from the viewer, and up from the
 * landing. Lengths are drawn at half their size. Errors are only drawn up and down, and `factor` times as large as the rest.
 */

export const SCALE = 0.5
/** Skins are drawn this much thicker than they are, so that one that lies low still has metal under it. */
const THICKER = 4
/** It is turned a little, so that every face that the air runs into looks toward the viewer. */
const TURNED = 0.42
const turn = (along: number, away: number): Vec2 => [RIGHT[0] * along + AWAY[0] * away, RIGHT[1] * along + AWAY[1] * away]
/** The way back along the wing's chord, and the way along the wing. */
export const [CHORD, SPAN] = [turn(Math.cos(TURNED), Math.sin(TURNED)), turn(-Math.sin(TURNED), Math.cos(TURNED))]
/** How high the landing is on the plate that the panel is measured on, and in the wing. */
export const [ON_PLATE, IN_WING] = [10, 34]
/** Where everything is cut open, clear of the screws in the middle. */
export const CUT = -12

/** Places along each of the two stretches where they are drawn. */
const FINE = 24
/** How far over the panel the limits of a step are drawn, in real mm from its edge. */
const OVER = 15
/** The ledge that the panel lies on, and how thick that is. */
const LEDGE = 18
export const SHEET = 2.5
/** How much of the wing there is on each side of the opening, along the wing. */
export const BESIDE = 13

export type Wing = SkinBody & { kind: 'opening' }
export type SkinPlan = {
  body: SkinBody
  /** The player's two stretches of skin, with the letters where each starts and ends, and which of its ends meets the wing. */
  stretches: readonly { feature: string; between: readonly [string, string]; meets: EdgeEnd }[]
  letters: Readonly<Record<'landing' | 'front' | 'side', string>>
  /** What it goes into. Left out in the handbook. */
  wing?: { body: Wing; steps: readonly StepLimit[] } | undefined
}

/** How far a skin is above its true profile, on its two stretches. */
export type Skins = readonly [EdgeState, EdgeState]

/** How the panel stands on the bench: off its place along the chord and along the wing, how high its landing is, and how it is turned. */
export type Stance = { u: number; v: number; lift: number; roll: number; pitch: number; yaw: number; aside: number }
export const STILL: Stance = { u: 0, v: 0, lift: ON_PLATE, roll: 0, pitch: 0, yaw: 0, aside: 0 }

/** Where a point of the panel is on the stage. */
export function placed({ u, v, lift, roll, pitch, yaw }: Stance, [pu, pv, pz]: Point3): Point3 {
  // About the chord, then about the way along the wing, then about the upright.
  const [v1, z1] = [pv * Math.cos(roll) - pz * Math.sin(roll), pv * Math.sin(roll) + pz * Math.cos(roll)]
  const [u2, z2] = [pu * Math.cos(pitch) - z1 * Math.sin(pitch), pu * Math.sin(pitch) + z1 * Math.cos(pitch)]
  const [u3, v3] = [u + u2 * Math.cos(yaw) - v1 * Math.sin(yaw), v + u2 * Math.sin(yaw) + v1 * Math.cos(yaw)]
  return [CHORD[0] * u3 + SPAN[0] * v3, CHORD[1] * u3 + SPAN[1] * v3, lift + z2]
}

const FACTORS = [10, 5, 2, 1]
/** The largest factor at which a skin this far off its true profile still has metal under it. */
export const skinFactor = (reach: number): number => FACTORS.find((k) => k * SCALE * reach <= 4.5 + 1e-9) ?? 1

const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.max(0, Math.min(1, t))
/** The height of a line of points that runs from left to right or back, where it passes this far along. */
export function heightOn(line: readonly Vec2[], u: number): number {
  const i = Math.max(0, line.findIndex((p, n) => { const q = line[n + 1]; return q !== undefined && (p[0] - u) * (q[0] - u) <= 0 }))
  const [a, b] = [line[i] as Vec2, line[i + 1] ?? line[i] as Vec2]
  return a[0] === b[0] ? a[1] : lerp(a[1], b[1], (u - a[0]) / (b[0] - a[0]))
}

export type SkinShaped = ReturnType<typeof skinShape>
export function skinShape(plan: Pick<SkinPlan, 'body' | 'wing'>, factor: number) {
  const { body: { shape, wide } } = plan
  const { long, meets } = shape
  const along = (x: number) => (x - long / 2) * SCALE
  const across = (z: number) => (z - wide.max / 2) * SCALE
  /** How high a skin is that is `off` its true profile. */
  const high = (x: number, off = 0) => SCALE * (skinAt(shape, x) + factor * off) + THICKER
  /** Every place along the panel where its skin is drawn. */
  const places = Array.from({ length: 2 * FINE + 1 }, (_, i) => (i <= FINE ? (meets * i) / FINE : meets + ((long - meets) * (i - FINE)) / FINE))

  /** How far a panel is off at all of those places. Its two stretches are one surface, so they meet halfway where they do not agree. */
  function spread([front, rear]: Skins): number[] {
    const [a, b] = [front.at(-1) ?? 0, rear[0] ?? 0]
    const both = (a + b) / 2
    return places.map((x) => (x <= meets ? offsetAt(front, (x / meets) * (front.length - 1)) + (both - a) * (x / meets) ** 3
      : offsetAt(rear, ((x - meets) / (long - meets)) * (rear.length - 1)) + (both - b) * ((long - x) / (long - meets)) ** 3))
  }
  const top = (off: readonly number[]): Vec2[] => places.map((x, i) => [along(x), high(x, off[i])])
  /** The panel cut along the chord. */
  const panel = (off: readonly number[]): Vec2[] => [...top(off), [along(long), 0], [along(0), 0]]
  const level = (off: number): number[] => places.map(() => off)

  /** Between two lines that run the same way. */
  const strip = (upper: readonly Vec2[], lower: readonly Vec2[]): Vec2[] => [...upper, ...lower.toReversed()]
  const run = (from: number, to: number, count = 8) => Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count)
  /** The part of the zone of one stretch, by its place in the plan. */
  const zone = (i: number, { outside, inside }: { outside: number; inside: number }) => {
    const xs = places.slice(i ? FINE : 0, i ? undefined : FINE + 1)
    const [upper, lower] = [outside, -inside].map((off) => xs.map((x): Vec2 => [along(x), high(x, off)])) as [Vec2[], Vec2[]]
    return { outline: strip(upper, lower), upper, lower }
  }

  const { body: wing } = plan.wing ?? {}
  const rear = long + (wing?.gap ?? 0)
  /** How far the skin of the wing is off at one of the two edges of the opening. */
  const skinOff = ([front, back]: Skins, i: number) => (i ? back[0] : front.at(-1)) ?? 0
  /** Where a step may be, over a little of the panel next to one of its edges, and how much of the panel is beyond that. */
  function step(i: number, { proud, recessed }: StepLimit, off: readonly number[], around: Skins) {
    const xs = i ? run(long - OVER, long) : run(0, OVER)
    const zero = skinOff(around, i)
    const at = (d: number) => xs.map((x): Vec2 => [along(x), high(x, zero + d)])
    const own = xs.map((x): Vec2 => [along(x), heightOn(top(off), along(x))])
    const [most, least] = [at(proud), at(-recessed)]
    const [over, under] = [own.map(([u, z], n): Vec2 => [u, Math.max(z, (most[n] as Vec2)[1])]), own.map(([u, z], n): Vec2 => [u, Math.min(z, (least[n] as Vec2)[1])])]
    const past = (line: readonly Vec2[], limit: readonly Vec2[]) => Math.max(...line.map((p, n) => Math.abs(p[1] - (limit[n] as Vec2)[1]))) > SCALE * factor * 1e-6
    return { allowed: strip(most, least), upper: most, lower: least, beyond: past(over, most) ? strip(over, most) : past(under, least) ? strip(least, under) : undefined }
  }

  /** The wing cut along the chord: beside the opening, where its skin runs on, and through the opening. */
  function wingAt(around: Skins) {
    if (!wing) return undefined
    const { upper, lower, floor } = wingAround(shape)
    const reach = wing.around
    const offAt = (x: number): number => {
      const [front, back] = around
      if (x <= 0) return offsetAt(front, lerp(0, front.length - 1, (x + reach) / reach)) * lerp(0, 1, (x + reach + 24) / 24)
      if (x >= rear) return offsetAt(back, lerp(0, back.length - 1, (x - rear) / reach)) * lerp(1, 0, (x - rear - reach) / 24)
      return lerp(skinOff(around, 0), skinOff(around, 1), x / rear)
    }
    const lift = (y: number) => THICKER * Math.min(1, (y - floor) / 20)
    const draw = ([x, y]: Vec2): Vec2 => [along(x), SCALE * (y + factor * offAt(x)) + lift(y)]
    const over = upper.map(draw)
    const under = lower.map(([x, y]): Vec2 => [along(x), SCALE * y + lift(y)])
    const skin = (x: number) => heightOn(over, along(x))
    const wall = 3
    /** The inside of its skin, from the nose to the tail. */
    const inside = (from: number, to: number) => run(from, to, 16).map((x): Vec2 => [along(x), skin(x) - wall])
    const below = (from: number, to: number) => run(from, to, 16).map((x): Vec2 => [along(x), heightOn(under, along(x)) + wall - 0.5])
    const [nose, tail] = [-0.42 * long, 1.58 * long]
    const [ahead, behind] = [over.filter(([u]) => u < along(0) - 1e-6), over.filter(([u]) => u > along(rear) + 1e-6)]
    const ledge = (x: number, way: 1 | -1): Vec2[] => [[along(x), skin(x)], [along(x), 0], [along(x + way * LEDGE), 0], [along(x + way * LEDGE), -SHEET], [along(x - way * 8), -SHEET]]
    const [front, back] = [ledge(0, 1), ledge(rear, -1)]
    return {
      whole: { outline: [...over, ...under.slice(0, -1)], hole: [...inside(nose, tail), ...below(nose, tail).toReversed()] },
      open: [...behind.toReversed(), ...back, ...inside(rear + 12, tail), ...below(nose, tail).toReversed(), ...inside(nose, -12), ...front.toReversed(), ...ahead.toReversed(), ...under.toReversed().slice(1)],
      shelf: [along(LEDGE), along(rear - LEDGE)] as Vec2,
      /** A painted stripe on its nose, and one in front of its tail. */
      stripes: ([[-0.45 * long, -0.33 * long], [1.52 * long, 1.57 * long]] as const).map(([a, b]) => strip(run(a, b, 10).map((x): Vec2 => [along(x), skin(x) + 0.3]), run(a, b, 10).map((x): Vec2 => [along(x), skin(x) - 1]))),
      foot: heightOn(under, 0),
      skin,
    }
  }

  return {
    factor, long, meets, rear, places, along, across, high, spread, top, panel, level, strip, zone, step, wingAt, skinOff,
    /** The panel from its near side to its far one, and the opening. */
    sides: [across(0), across(wide.max)] as Vec2,
    opening: wing ? [across(0) - 0.05, across(0) + SCALE * wing.wide.max] as Vec2 : undefined,
    holes: shape.holes.at.map(([x, z]) => ({ x, at: [along(x), across(z)] as Vec2, radius: (SCALE * shape.holes.size) / 2 })),
  }
}
