import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { edgeHold, inspectEdge, requireFeature } from '../../src/engine'
import { curvedPlate, frame } from '../../src/engine/rules/examples'
import { edgeDrift, edgeMiddle, edgeZone, exampleEdge, plateLimits } from '../../src/stage/edge-example'
import { plateWithCurvedEdge } from '../../src/parts/plates'

const { stations } = requireFeature(plateWithCurvedEdge({ id: 'p', size: [100, 80], radius: 50, controls: [] }), 'edge', 'edge')
const drawn = (value: number, unequal?: number, ...letters: string[]) =>
  curvedPlate([frame('profile-of-a-surface', { value, datums: letters.map((letter) => ({ letter })), ...(unequal !== undefined && { unequal }) })])
const unit = fc.double({ min: 0, max: 1, noNaN: true })

describe('the example edge', () => {
  // The sliders may only ever show a part that inspection would accept.
  it('always passes inspection to the drawing it illustrates', async () => {
    await fc.assert(fc.property(fc.integer({ min: 1, max: 2000 }), fc.option(unit, { nil: undefined }), unit, unit, fc.double({ min: 0, max: 50, noNaN: true }), (thousandths, share, place, ripple, phase) => {
      const value = thousandths / 1000
      const unequal = share === undefined ? undefined : share * value
      const zone = edgeZone(drawn(value, unequal, 'A', 'B', 'C'), 'tested')
      const state = exampleEdge(stations, zone, { place: 2 * place - 1, ripple }, phase)
      expect(state).toHaveLength(stations.length)
      expect(inspectEdge({ value, ...(unequal !== undefined && { unequal }) }, state)).toBe(true)
    }), { numRuns: 300, seed: 8 })
  })

  it('reaches both sides of the zone, also when the zone is all on one side', () => {
    for (const zone of [{ outside: 0.2, inside: 0.2 }, { outside: 0, inside: 0.4 }]) {
      expect(exampleEdge(stations, zone, { place: 1, ripple: 0 }, 0)).toEqual(stations.map(() => expect.closeTo(zone.outside, 12) as number))
      expect(exampleEdge(stations, zone, { place: -1, ripple: 0 }, 0)).toEqual(stations.map(() => expect.closeTo(-zone.inside, 12) as number))
      const full = exampleEdge(stations, zone, { place: 0, ripple: 1 }, 0)
      expect(Math.max(...full) - Math.min(...full)).toBeGreaterThan(0.36)
    }
  })

  it('has no room left to move once the ripple fills the zone', () => {
    const zone = { outside: 0.1, inside: 0.3 }
    expect(edgeMiddle(zone, { place: 1, ripple: 1 })).toBeCloseTo(-0.1, 12)
    expect(edgeMiddle(zone, { place: 1, ripple: 0.5 })).toBeCloseTo(0, 12)
  })

  it('knows when nothing limits it', () => {
    expect(edgeZone(curvedPlate([]), 'tested').limited).toBe(false)
    expect(edgeZone(drawn(0.4, undefined, 'A'), 'tested').limited).toBe(true)
  })
})

describe('how the zone moves', () => {
  const moves = (...letters: string[]) => {
    const { drift, lean } = edgeDrift(edgeHold(drawn(0.4, undefined, ...letters), 'tested'), 7, 0)
    return [drift.x, drift.y, drift.turn, ...lean].map((n) => n !== 0)
  }

  // Along each stop, turning, and leaning over on two sides.
  it('only in the ways no datum stops, and visibly even without motion', () => {
    expect(moves()).toEqual([true, true, true, true, true])
    expect(moves('A')).toEqual([true, true, true, false, false])
    expect(moves('A', 'B')).toEqual([true, false, false, false, false])
    expect(moves('A', 'C')).toEqual([false, true, false, false, false])
    expect(moves('A', 'B', 'C')).toEqual([false, false, false, false, false])
  })
})

describe('the rest of the plate', () => {
  it('reads its limits from the locked frames', () => {
    expect(plateLimits(plateWithCurvedEdge({ id: 'p', size: [100, 80], radius: 50, controls: [] }), 'edge')).toEqual({ face: 0.05, long: 0.05, end: 0.05 })
  })
})
