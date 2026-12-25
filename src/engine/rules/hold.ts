import { controlsOn, datumLetters, findFeature, firstSegment, isRunout, requireFeature } from '../model/lookup'
import type { Part, Segment } from '../model/types'
import { type Freedom, matters, stoppedBy } from './audit'

/** What the drawing does for the members of a pattern, for the live view to act out. */
export type PatternHold = {
  /** How many members the callouts reach, counted from the one the leader points to. */
  covered: number
  /** Whether covered axes are held to each other. 'one-way' is a zone of two planes, with no diameter symbol. */
  located: 'round' | 'one-way' | 'no'
  /** Whether covered axes are held square to the face. It takes a datum: a frame without one has nothing to be square to. */
  square: 'round' | 'one-way' | 'no'
}

/** Reads the same drawing as the audit, but says what each member may do rather than what is missing. */
export function patternHold(part: Part, featureId: string): PatternHold {
  const { centers, statedCount } = requireFeature(part, featureId, 'cylinders')
  const own = part.datumFeatures.filter((d) => d.feature === featureId).map((d) => d.letter)
  const frames = controlsOn(part, featureId).filter((c) => c.target.attach === 'size').flatMap((c) =>
    c.segments.map((segment) => ({ characteristic: c.characteristic, segment })))

  const positions = frames.filter((f) => f.characteristic === 'position')
  const located = positions.some((f) => f.segment.diameter) ? 'round' : positions.length ? 'one-way' : 'no'
  const squares = frames.filter((f) => {
    if (f.characteristic !== 'position' && f.characteristic !== 'perpendicularity') return false
    const stopped = stoppedBy(part, datumLetters(f.segment).filter((letter) => !own.includes(letter)))
    return stopped.has('u') && stopped.has('v')
  })
  const square = squares.some((f) => f.segment.diameter) ? 'round' : squares.length ? 'one-way' : 'no'
  return { covered: Math.max(0, Math.min(statedCount, centers.length)), located, square }
}

/** What the drawing does for one hole measured from other features, for the live view to act out. */
export type BoreHold = {
  /** Whether a position frame gives the axis a zone to stay in. 'one-way' is a zone of two planes. */
  zone: 'round' | 'one-way' | 'no'
  /** The ways the hole can still slide, because no datum in the frame stops it. */
  free: Freedom[]
  /** Whether a pattern of them can still turn as a whole. Around a bore, it takes one more datum to stop that. */
  turns: boolean
  /** Whether a frame holds the axis square to the face, or along the axis it is measured from. */
  square: boolean
}

export function boreHold(part: Part, featureId: string): BoreHold {
  const { located, square } = patternHold(part, featureId)
  const positions = controlsOn(part, featureId).filter((c) => c.target.attach === 'size' && c.characteristic === 'position').flatMap((c) => c.segments)
  const stopped = stoppedBy(part, positions.flatMap(datumLetters))
  return { zone: located, free: (['x', 'y'] as const).filter((f) => !stopped.has(f)), turns: !stopped.has('w'), square: square !== 'no' }
}

/**
 * What limits how far a round feature may bend, for the live view to act out. By its size alone, by a frame
 * on its surface that comes on top of that, or by one on its size dimension that replaces it.
 */
export type StraightHold = { by: 'size' } | { by: 'surface' | 'axis'; segment: Segment }

export function straightHold(part: Part, featureId: string): StraightHold {
  const frames = controlsOn(part, featureId).filter((c) => c.characteristic === 'straightness')
  const [axis, surface] = [frames.find((c) => c.target.attach === 'size'), frames.find((c) => c.target.attach === 'surface')]
  return axis ? { by: 'axis', segment: firstSegment(axis) } : surface ? { by: 'surface', segment: firstSegment(surface) } : { by: 'size' }
}

/** What limits the shape of a plate, for the live view to act out. */
export type SlabHold = {
  /** Whether it still has to fit between two perfect planes at its largest size. */
  rule1: boolean
  /** The frames on the face, and the one on the dimension, which holds the plane halfway through. */
  flat?: Segment
  parallel?: Segment
  middle?: Segment
}

export function slabHold(part: Part, featureId: string): SlabHold {
  const on = (characteristic: 'flatness' | 'parallelism', attach: 'surface' | 'size') => {
    const control = controlsOn(part, featureId).find((c) => c.characteristic === characteristic && c.target.attach === attach)
    return control && firstSegment(control)
  }
  const [flat, middle, parallel] = [on('flatness', 'surface'), on('flatness', 'size'), on('parallelism', 'surface')]
  return { rule1: !middle, ...(flat && { flat }), ...(parallel && { parallel }), ...(middle && { middle }) }
}

/** What the drawing does for an edge or a groove, for the live view to act out. */
export type EdgeHold = {
  /** Whether a profile frame gives the edge a band to stay in. */
  zoned: boolean
  /** The ways that band can still move, because no datum in the frame stops it. */
  free: Freedom[]
}

export function edgeHold(part: Part, featureId: string): EdgeHold {
  const edge = findFeature(part, featureId)
  if (edge?.kind !== 'edge' && edge?.kind !== 'cradle') throw new Error(`${part.id} has no edge called "${featureId}"`)
  const frames = controlsOn(part, featureId).filter((c) => c.characteristic === 'profile-of-a-surface').flatMap((c) => c.segments)
  const stopped = stoppedBy(part, frames.flatMap(datumLetters))
  return { zoned: frames.length > 0, free: matters(edge).filter((f) => !stopped.has(f)) }
}

/** What the drawing does for a surface that turns, for the live view to act out. */
export type TurnedHold = {
  /** How far each ring may move by itself, and how far the whole surface may move together. Absent when no frame says. */
  ring: number | undefined
  whole: number | undefined
  /** How much the radius may change from end to end, wherever the surface sits. */
  form: number | undefined
  /** The ways the surface can still move, because no frame ties it to an axis. */
  free: Freedom[]
}

export function turnedHold(part: Part, featureId: string): TurnedHold {
  const surface = requireFeature(part, featureId, 'turned')
  const frames = controlsOn(part, featureId).filter(isRunout)
  const value = (name: string) => frames.find((c) => c.characteristic === name)?.segments[0]?.value
  const stopped = stoppedBy(part, frames.flatMap((c) => c.segments).flatMap(datumLetters))
  const form = controlsOn(part, featureId).find((c) => c.characteristic === 'cylindricity')?.segments[0]?.value
  return { ring: value('circular-runout'), whole: value('total-runout'), form, free: matters(surface).filter((f) => !stopped.has(f)) }
}
