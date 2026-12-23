import { type CylinderPattern, type CylinderState, type PatternHold, type Segment, type Vec2, zoneDiameter } from '../engine'

export type Look = {
  /** Actual size of every hole. */
  size: number
  /** How far each axis is pushed toward the edge of its zone, from 0 to 1. */
  reach: number
  /** Moves the part slowly through other states it could be in. */
  phase: number
  /** How far to move anything the drawing does not hold, in mm. */
  loose: number
}

const DIRECTIONS = [0.6, 2.5, 4.1, 5.5]

/**
 * One part the drawing allows. Whatever the drawing holds stays in its zone, and whatever it does
 * not hold wanders, so that a missing control looks like freedom.
 */
export function exampleState(pattern: CylinderPattern, position: Segment | undefined, hold: PatternHold, look: Look): CylinderState[] {
  const { size, reach, phase, loose } = look
  const polar = (r: number, a: number): Vec2 => [r * Math.cos(a), r * Math.sin(a)]
  // Holes that are not held square all lean together, because they are still held to each other.
  const commonLean = polar(loose, 0.9 + phase * 0.5)

  return pattern.centers.map((_, i) => {
    const angle = (DIRECTIONS[i % DIRECTIONS.length] ?? 0) + phase * (i % 2 ? -0.35 : 0.35)
    const held = i < hold.covered
    const wander = polar(loose * (0.8 + 0.2 * Math.sin(phase * 0.6 + i)), angle)

    let [x, y] = wander
    if (held && position && hold.located !== 'no') {
      const zone = (reach * zoneDiameter(pattern, position, size)) / 2
      const within = polar(zone, angle)
      x = within[0]
      y = hold.located === 'round' ? within[1] : wander[1]
    }
    const [lx, ly] = held && hold.square ? [0, 0] : held ? commonLean : polar(loose * 0.7, angle + 2)
    return { size, ends: [[x + lx / 2, y + ly / 2], [x - lx / 2, y - ly / 2]] }
  })
}
