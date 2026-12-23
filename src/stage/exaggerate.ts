import type { CylinderState, SizeLimits, Vec2 } from '../engine'

/** A cylinder as it is drawn: its center at each end, and its radius. In mm on the stage. */
export type ShownCylinder = { top: Vec2; bottom: Vec2; radius: number }

export type Circle = { at: Vec2; radius: number }

/**
 * Real deviations are too small to see, so the stage draws
 *
 *   shown = reference + factor × (actual − reference)
 *
 * Pins and holes that meet share one reference size and one set of basic locations. Clearance and
 * interference are then magnified alike, so the picture touches exactly when the parts do.
 */
export function exaggerate(factor: number, reference: number) {
  const radius = (size: number) => (reference + factor * (size - reference)) / 2
  const point = ([x, y]: Vec2, [dx, dy]: Vec2): Vec2 => [x + factor * dx, y + factor * dy]
  const cylinder = (center: Vec2, { size, ends: [top, bottom] }: CylinderState): ShownCylinder =>
    ({ top: point(center, top), bottom: point(center, bottom), radius: radius(size) })
  return { factor, reference, radius, point, cylinder, length: (real: number) => factor * real }
}

/** The end of a cylinder nearer the viewer, for flat pictures of it. */
export const atTop = ({ top, radius }: ShownCylinder): Circle => ({ at: top, radius })

export type Exaggeration = ReturnType<typeof exaggerate>

const FACTORS = [20, 10, 5, 2, 1]

/** The largest factor at which a hole at the edge of its zone still stays within `room` of its basic location. */
export function chooseFactor(options: { reference: number; size: SizeLimits; zone: number; room: number }): number {
  const { reference, size, zone, room } = options
  const reach = (k: number) => (reference + k * (size.max - reference)) / 2 + (k * zone) / 2
  return FACTORS.find((k) => reach(k) <= room) ?? 1
}

/** The same holes after the whole part slides and turns a little. */
export function move(centers: readonly Vec2[], states: readonly CylinderState[], by: { x: number; y: number; rotation: number }): CylinderState[] {
  return states.map(({ size, ends }, i) => {
    const [cx, cy] = centers[i] as Vec2
    const shift = ([x, y]: Vec2): Vec2 => [x + by.x - by.rotation * cy, y + by.y + by.rotation * cx]
    return { size, ends: [shift(ends[0]), shift(ends[1])] }
  })
}

const apart = (a: Vec2, b: Vec2) => Math.hypot(a[0] - b[0], a[1] - b[1])

/** The smallest gap between a pin and the hole around it, as drawn. Negative where they overlap. */
export function clearance(pin: ShownCylinder, hole: ShownCylinder): number {
  return hole.radius - pin.radius - Math.max(apart(pin.top, hole.top), apart(pin.bottom, hole.bottom))
}

/** Outline of the part of a pin that falls outside its hole. Empty when the pin is inside. */
export function crescent(pin: Circle, hole: Circle): Vec2[] {
  const d = apart(pin.at, hole.at)
  if (d + pin.radius <= hole.radius + 1e-9 || d === 0) return []
  const toPin = Math.atan2(pin.at[1] - hole.at[1], pin.at[0] - hole.at[0])
  const arc = ({ at, radius }: Circle, from: number, to: number): Vec2[] =>
    Array.from({ length: 65 }, (_, i) => {
      const a = from + ((to - from) * i) / 64
      return [at[0] + radius * Math.cos(a), at[1] + radius * Math.sin(a)]
    })
  if (d >= pin.radius + hole.radius) return arc(pin, 0, 2 * Math.PI)
  const angle = (own: number, other: number) => Math.acos(Math.max(-1, Math.min(1, (d * d + own * own - other * other) / (2 * d * own))))
  const inHole = angle(hole.radius, pin.radius)
  const inPin = Math.PI - angle(pin.radius, hole.radius)
  return [...arc(pin, toPin - inPin, toPin + inPin), ...arc(hole, toPin + inHole, toPin - inHole)]
}
