import type { Part } from '../engine'

/** How thick the drawing lets the plate be, and how thick the example is. */
export type Thickness = {
  size: number
  /** How far that is from the middle of its limits. */
  off: number
  /** Half the distance between the limits. */
  half: number
}

/**
 * The example's thickness, from 0 for the thinnest to 1 for the thickest. A bowed face takes some of the
 * room: measured straight through, the plate must not be thinner than its lower limit anywhere, and all of
 * it must fit between two planes as far apart as its upper limit.
 */
export function exampleThickness({ thickness }: Part, share: number, bowed: number): Thickness | undefined {
  if (!thickness) return undefined
  const { min, max } = thickness
  const thinnest = Math.min(max, min + bowed)
  const size = thinnest + share * (max - thinnest)
  return { size, off: size - (min + max) / 2, half: (max - min) / 2 }
}
