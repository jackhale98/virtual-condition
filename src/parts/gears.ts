import type { Vec2 } from '../engine'

/*
 * Gear teeth with the true curve, so that two of them really touch when they should. Errors between the shafts
 * are magnified on the stage. The teeth are drawn thinner by just as much, and so they come together exactly
 * where the drawing of the gears says that they bind.
 */

const PRESSURE = (20 * Math.PI) / 180
const FLANK = 6

/** `room` is how much closer the shafts can come, as drawn, before the teeth touch. The first tooth points along x. */
export function gearOutline(teeth: number, module: number, room: number): Vec2[] {
  const pitch = (module * teeth) / 2
  const base = pitch * Math.cos(PRESSURE)
  const [tip, root] = [pitch + module, Math.max(pitch * 0.45, pitch - module - room - 0.3)]
  // Half of the angle that one tooth takes at the pitch circle, less a quarter of the play between the flanks.
  const half = Math.PI / (2 * teeth) - (room * Math.tan(PRESSURE)) / (2 * pitch)
  const involute = (r: number) => { const a = Math.acos(Math.min(1, base / r)); return Math.tan(a) - a }
  /** How far a flank is from the middle of its tooth at one radius. */
  const width = (r: number) => Math.max(0.004, half + involute(pitch) - involute(Math.max(r, base)))
  const from = Math.max(base, root)
  const flank = [...(root < base ? [root] : []), ...Array.from({ length: FLANK }, (_, i) => from + ((tip - from) * i) / (FLANK - 1))]
  return Array.from({ length: teeth }, (_, t) => (2 * Math.PI * t) / teeth).flatMap((middle): Vec2[] => [
    ...flank.map((r): Vec2 => polar(r, middle - width(r))), ...[...flank].reverse().map((r): Vec2 => polar(r, middle + width(r))),
  ])
}

const polar = (r: number, a: number): Vec2 => [r * Math.cos(a), r * Math.sin(a)]

export const placed = (outline: readonly Vec2[], [x, y]: Vec2, turn: number): Vec2[] => {
  const [c, s] = [Math.cos(turn), Math.sin(turn)]
  return outline.map(([px, py]) => [x + px * c - py * s, y + px * s + py * c])
}

/** How each gear stands so that a tooth of the first points at a gap of the second. */
export const meshing = (from: Vec2, to: Vec2, teeth: number): Vec2 => {
  const toward = Math.atan2(to[1] - from[1], to[0] - from[0])
  return [toward, toward + Math.PI + Math.PI / teeth]
}

const within = (outline: readonly Vec2[], [x, y]: Vec2): boolean => {
  let odd = false
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length] as Vec2
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) odd = !odd
  })
  return odd
}

const CELL = 0.12
/** Small squares that cover where two gears are in the same place, around the point where they mesh. */
export function overlap(one: readonly Vec2[], other: readonly Vec2[], [x, y]: Vec2, reach: number): Vec2[] {
  // Only the teeth near that point can meet, and testing against those alone is far quicker.
  const near = (list: readonly Vec2[]) => list.map(([px, py]): Vec2 => [px - x, py - y]).filter(([px, py], i, all) => [all.at(i - 1), [px, py], all[(i + 1) % all.length]].some((p) => p && Math.hypot(p[0] ?? 0, p[1] ?? 0) < reach + 4))
  const [a, b] = [near(one), near(other)]
  const steps = Math.ceil(reach / CELL)
  const found: Vec2[] = []
  for (let i = -steps; i <= steps; i++) {
    for (let k = -steps; k <= steps; k++) {
      const at: Vec2 = [i * CELL, k * CELL]
      if (within(a, at) && within(b, at)) found.push([x + at[0], y + at[1]])
    }
  }
  return found
}
export const OVERLAP_CELL = CELL
