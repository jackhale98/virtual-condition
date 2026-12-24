import type { Vec2 } from '../engine'
import { type Cut, plate } from './solids'

/** A hexagon head, as wide as those on M8 bolts. */
export function hexHead([x, y]: Vec2, z0: number, height: number, cut?: Cut) {
  const corners = Array.from({ length: 6 }, (_, i): Vec2 => [x + 9.5 * Math.cos((i * Math.PI) / 3), y + 9.5 * Math.sin((i * Math.PI) / 3)])
  const behind = !cut || corners.some(([cx, cy]) => (cx - cut.through[0]) * cut.toward[0] + (cy - cut.through[1]) * cut.toward[1] < -0.5)
  return behind ? plate(corners, [], z0, height, cut) : undefined
}
