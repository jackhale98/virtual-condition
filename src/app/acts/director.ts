import type { Vec2 } from '../../engine'
import type { Scenery } from '../../stage/scenery'
import type { Point3 } from '../../stage/stage'
import type { LensView } from '../Lens'
import type { Note } from '../words'
import type { PinScene, Scene } from './types'

export type Project = (point: Point3) => Vec2

/**
 * A place the lens shows just as it is on the bench, only larger. For the views where the rules change
 * something other than the player's own feature. `slider` is the rule whose reading goes under the glass.
 */
export type CloseUp = { name: string; where: string; at: Point3; slider: string; /** What to say under the glass instead, while no rule is being moved. */ caption?: string }

/** `where` finishes "Magnifying lens on". */
export type Spot = { name: string; where: string; next: string }

/** One moment of a scene, worked out for the stage, the lens and the tags. */
export type Moment<L> = {
  look: L
  /** From the usual view, 0, to looking straight at the cut, 1. */
  view: number
  /** Where a place the lens can look at is now, and where it belongs on a perfect part. */
  spot: (index: number) => { now: Point3; home: Point3 } | undefined
  lens: (index: number) => LensView | undefined
  /** Other places than the usual ones, or the same in another order. */
  spots?: readonly Spot[] | undefined
  /** What the lens looks at instead, if this view is not about the player's own feature. */
  close?: readonly CloseUp[] | undefined
  /** Whether something lies at the bottom of the picture that should be seen. The lens then waits at the top, and the lower tag shows only its head. */
  low?: boolean | undefined
  /** Where the string of a tag is tied. */
  tie: (note: Note, project: Project) => Point3 | undefined
  /** Datum letters that stand on the bench. */
  flags?: readonly { letter: string; at: Point3 }[] | undefined
}

/** The bench half of an act. */
export type Director<S extends Scene | PinScene, L> = {
  scenery: (plan: S['plan']) => Scenery<L>
  /** The places the lens can look at. */
  spots: (plan: S['plan']) => readonly Spot[]
  moment: (scene: S, phase: number) => Moment<L>
}
