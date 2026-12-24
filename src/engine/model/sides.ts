import { controlsOn, findFeature, firstSegment } from './lookup'
import type { Part, PlanarFace, SizeLimits, Vec2 } from './types'

/** Which flat face a datum is: z for the large one, y for the long side and x for the end. */
export type Axis = PlanarFace['normal']

/** A side that a plate sits against. `within` is how wide a zone its own frame gives it. */
export type Side = { length: number; within: number }
export type Sides = { long: Side; end: Side; thickness: SizeLimits['max'] }

/** A hole that its drawing measures in another order than the part seats in. */
export type Reseated = { sides: Sides; order: readonly Axis[]; center: Vec2 }

const planeOf = (part: Part, letter: string): PlanarFace | undefined => {
  const datum = part.datumFeatures.find((d) => d.letter === letter && d.attach === 'surface')
  const feature = datum && findFeature(part, datum.feature)
  return feature?.kind === 'plane' ? feature : undefined
}

/**
 * The side that is named in a frame in place of the one across from it, which is the one that the part seats against. It has
 * to be in the same place in the order, so that the part is held the same way but for where those two sides are.
 */
export function behindOf(part: Part, letters: readonly string[]): string | undefined {
  const named = letters.map((letter) => planeOf(part, letter))
  const [other, ...more] = named.filter((p) => p?.behind !== undefined)
  if (!other || more.length) return undefined
  const across = part.datumFeatures.find((d) => d.feature === other.behind)?.letter
  return letters.map((letter, i) => (named[i] === other ? across : letter)).join() === part.seating.slice(0, letters.length).join() ? other.id : undefined
}

/** The faces behind some datum letters, or nothing if one of them is not a flat face. */
export function axesOf(part: Part, letters: readonly string[]): Axis[] | undefined {
  const axes = letters.flatMap((letter) => planeOf(part, letter)?.normal ?? [])
  return axes.length === letters.length ? axes : undefined
}

/**
 * What the drawing says about the two sides of a plate that lies on its face against them. Nothing if
 * it seats another way, or if either side is held by anything but one frame that measures it from the
 * datums before it, because its errors would then mean something else.
 */
export function sidesOf(part: Part): Sides | undefined {
  if (axesOf(part, part.seating)?.join('') !== 'zyx' || !part.thickness) return undefined
  const [long, end] = [1, 2].map((place): Side | undefined => {
    const side = planeOf(part, part.seating[place] ?? '')
    const [frame, ...more] = side ? controlsOn(part, side.id) : []
    if (!side?.length || !frame || more.length > 0 || frame.characteristic !== 'perpendicularity') return undefined
    const { value, datums } = firstSegment(frame)
    return datums.map((d) => d.letter).join() === part.seating.slice(0, place).join() ? { length: side.flat ?? side.length, within: value } : undefined
  })
  return long && end && { long, end, thickness: part.thickness.max }
}
