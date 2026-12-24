import type { Vec2 } from '../engine'

/** The usual view: 28 degrees above the bench, from the front right. */
export const HOME = { azimuth: -0.944, elevation: 0.492 }
/** To the right in that view, along the bench. */
export const RIGHT: Vec2 = [-Math.sin(HOME.azimuth), Math.cos(HOME.azimuth)]
