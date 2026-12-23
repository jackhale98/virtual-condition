import { controlsOn, type EdgeHold, type EdgeState, firstSegment, type Part, profileZone, requireFeature, type Vec2 } from '../engine'
import type { Drift } from './edge-shape'

/** What the as-made rules set on an edge. */
export type EdgeAsMade = {
  /** Where the edge sits in its zone, from -1 for as far in as it goes to 1 for as far out. */
  place: number
  /** How much it ripples, from 0 for none to 1 for the whole width of the zone. */
  ripple: number
}

export type Zone = { outside: number; inside: number }

/** How far an edge that nothing controls is shown from its true profile, in mm. Only an illustration. */
const LOOSE: Zone = { outside: 0.35, inside: 0.35 }

/** The zone on this edge, or how far to let it wander when there is none. */
export function edgeZone(part: Part, featureId: string): Zone & { limited: boolean } {
  const frame = controlsOn(part, featureId).find((c) => c.characteristic === 'profile-of-a-surface')
  return frame ? { ...profileZone(firstSegment(frame)), limited: true } : { ...LOOSE, limited: false }
}

/** The middle of the ripple. A larger ripple leaves less room to move. */
export function edgeMiddle({ outside, inside }: Zone, { place, ripple }: EdgeAsMade): number {
  const room = (1 - ripple) * ((outside + inside) / 2)
  return (outside - inside) / 2 + place * room
}

/** One edge the drawing allows: how far it is from the true profile at every station. */
export function exampleEdge(stations: readonly Vec2[], zone: Zone, asMade: EdgeAsMade, phase: number): EdgeState {
  const middle = edgeMiddle(zone, asMade)
  const height = asMade.ripple * ((zone.outside + zone.inside) / 2)
  let along = 0
  const lengths = stations.map((p, i) => {
    const before = stations[i - 1] ?? p
    return (along += Math.hypot(p[0] - before[0], p[1] - before[1]))
  })
  const keep = (d: number) => Math.max(-zone.inside, Math.min(zone.outside, d))
  return lengths.map((s) => keep(middle + height * Math.sin((s / along) * 5 * Math.PI + 0.9 + phase * 0.8)))
}

/** How the whole zone moves where no datum stops it. In mm on the stage, and radians. `lean` moves the top only. */
export function edgeDrift({ free }: EdgeHold, reach: number, phase: number): { drift: Drift; lean: Vec2 } {
  const can = (way: EdgeHold['free'][number]) => free.includes(way)
  return {
    drift: {
      x: can('x') ? reach * Math.sin(phase * 0.7 + 1.1) : 0,
      y: can('y') ? reach * Math.sin(phase * 0.55 + 0.8) : 0,
      turn: can('w') ? 0.075 * Math.sin(phase * 0.5 + 1.4) : 0,
    },
    lean: [can('v') ? 0.6 * reach * Math.cos(phase * 0.45) : 0, can('u') ? 0.6 * reach * Math.cos(phase * 0.6 + 0.4) : 0],
  }
}

/** The locked frames on the rest of the plate: how flat its face is, and how square each side that meets a stop is. */
export function plateLimits(part: Part, featureId: string): { face: number; long: number; end: number } {
  const { squareTo } = requireFeature(part, featureId, 'edge')
  const on = (name: string, test: (f: Part['features'][number]) => boolean) => {
    const feature = part.features.find(test)
    const control = feature && controlsOn(part, feature.id).find((c) => c.characteristic === name)
    return control ? firstSegment(control).value : 0
  }
  return {
    face: on('flatness', (f) => f.id === squareTo),
    long: on('perpendicularity', (f) => f.kind === 'plane' && f.normal === 'y'),
    end: on('perpendicularity', (f) => f.kind === 'plane' && f.normal === 'x'),
  }
}
