import type { Vec2 } from '../engine'

/** The usual view: 28 degrees above the bench, from the front right. */
export const HOME = { azimuth: -0.944, elevation: 0.492 }
/** To the right in that view, along the bench. */
export const RIGHT: Vec2 = [-Math.sin(HOME.azimuth), Math.cos(HOME.azimuth)]
/** Away from the viewer, along the bench. */
export const AWAY: Vec2 = [-RIGHT[1], RIGHT[0]]
/** From how a machine is described, across the view and then away from it, to where it is on the bench. */
export const onBench = ([u, v]: Vec2): Vec2 => [RIGHT[0] * u + AWAY[0] * v, RIGHT[1] * u + AWAY[1] * v]
