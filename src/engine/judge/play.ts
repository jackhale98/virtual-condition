import type { CylinderPattern, CylinderState } from '../model/types'
import { requireMatch, type WorstPair } from './worst'

/** The most play allowed between a pin and the hole around it, on diameter. Only sizes matter, never location. */
export type PlayPair = { pin: CylinderPattern; hole: CylinderPattern }
export type WorstPlay = WorstPair & { clearance: number; limit: number }

export function clearanceClosedForm({ pin, hole }: PlayPair, limit: number): number {
  requireMatch(pin, hole)
  return limit - (hole.size.max - pin.size.min)
}

const STEPS = 10

/** Tries sizes across both pairs of limits. The worst pair is shown at true position, slid over until it touches. */
export function searchClearance({ pin, hole }: PlayPair, limit: number): WorstPlay {
  requireMatch(pin, hole)
  const across = ({ size: { min, max } }: CylinderPattern) => Array.from({ length: STEPS + 1 }, (_, i) => (i === STEPS ? max : min + ((max - min) * i) / STEPS))
  const [loosest] = across(pin).flatMap((p) => across(hole).map((h) => ({ p, h, clearance: h - p }))).sort((a, b) => b.clearance - a.clearance)
  if (!loosest) throw new Error('There are no sizes to try')
  const at = (size: number): CylinderState[] => pin.centers.map(() => ({ size, ends: [[0, 0], [0, 0]] }))
  const { p, h, clearance } = loosest
  return {
    margin: limit - clearance, clearance, limit, pins: at(p), holes: at(h), movement: { x: Math.max(0, clearance) / 2, y: 0, rotation: 0 },
    contacts: pin.centers.map((_, index) => ({ index, direction: [-1, 0] })),
  }
}
