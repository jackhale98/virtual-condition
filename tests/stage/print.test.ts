import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { indicatorMovement, type Section, type Vec2 } from '../../src/engine'
import { stationsOf } from '../../src/stage/page'
import { printOf, seenAt, type Tones } from '../../src/stage/print'

const LIMIT = 0.04
const sheet = { wide: 180, long: 300, margin: 6 }
const page = { sheet, round: 94, begins: 0.7 }
const u = [-90, 90] as const
const print = (sections: readonly Section[]) => printOf({ sections, limit: LIMIT, u }, page)
const drum = (left: number, right: number, off: Vec2 = [0, 0]): Section[] => [{ size: left, offset: off }, { size: right, offset: off }]
/** Every dot inside the margins, by its row and its column. */
const inked = ({ across, down, tones }: Tones) => Array.from({ length: down }, (_, row) => [...tones.slice(row * across, (row + 1) * across)].filter((t) => t > 0)).filter((r) => r.length)
const spread = (tones: Tones) => { const all = inked(tones).flat(); return Math.max(...all) - Math.min(...all) }
const mean = (list: readonly number[]) => list.reduce((a, b) => a + b, 0) / list.length

const small = fc.double({ min: -0.04, max: 0.04, noNaN: true })
const section = fc.record({ size: fc.double({ min: 29.9, max: 30, noNaN: true }), offset: fc.tuple(small, small) })

describe('the page that a drum prints', () => {
  // This is what keeps the page honest: it shows a fault exactly when the drum moves more than it may.
  it('looks even as long as the drum moves no more than it may, and never after that', async () => {
    let [even, uneven] = [0, 0]
    await fc.assert(fc.property(section, section, (a, b) => {
      const moves = indicatorMovement([a, b], 'whole-surface')
      const tones = print([a, b])
      for (const tone of inked(tones).flat()) expect(tone > 0 && tone < 1).toBe(true)
      if (moves <= LIMIT) { even++; expect(spread(tones)).toBeLessThan(0.07) } else { uneven++; expect(spread(tones)).toBeGreaterThan(0.15) }
    }), { numRuns: 300, seed: 15, examples: [[{ size: 30, offset: [0.02, 0] }, { size: 30, offset: [0.02, 0] }], [{ size: 30, offset: [0, 0] }, { size: 30, offset: [0, 0] }]] })
    expect(Math.min(even, uneven)).toBeGreaterThan(10)
  })

  it('gets plainer the further the drum is over', () => {
    expect(seenAt(LIMIT, LIMIT)).toBeLessThan(0.1)
    expect(seenAt(LIMIT * 1.01, LIMIT)).toBeGreaterThan(0.5)
    expect(seenAt(LIMIT * 1.8, LIMIT)).toBeGreaterThan(seenAt(LIMIT * 1.2, LIMIT))
  })

  it('has a dark band once in every turn of a drum that is off its axis, and nothing from side to side', () => {
    const rows = inked(print(drum(30, 30, [0.06, 0])))
    for (const row of rows) expect(Math.max(...row) - Math.min(...row)).toBeLessThan(1e-6)
    const tones = rows.map((r) => r[0] ?? 0)
    const peaks = tones.flatMap((t, i) => (t > (tones[i - 1] ?? 1) && t > (tones[i + 1] ?? 1) ? [i] : []))
    expect(peaks.length).toBeGreaterThan(1)
    const apart = (sheet.long / print(drum(30, 30)).down) * ((peaks[1] ?? 0) - (peaks[0] ?? 0))
    expect(Math.abs(apart - page.round)).toBeLessThan(5)
  })

  it('gets paler all the way to the thinner end of a tapered drum, the same in every row', () => {
    const rows = inked(print(drum(30, 29.9)))
    for (const row of rows) for (const [i, tone] of row.entries()) if (i) expect(tone).toBeLessThan(row[i - 1] ?? 0)
    expect(Math.max(...rows.map((r) => r[0] ?? 0)) - Math.min(...rows.map((r) => r[0] ?? 0))).toBeLessThan(1e-6)
    // The other way around when it is turned end for end.
    const turned = inked(print(drum(29.9, 30)))[0] ?? []
    expect(turned.at(-1)).toBeGreaterThan(turned[0] ?? 1)
  })

  it('prints dark where the drum came nearest to the roller above it, half a turn before', () => {
    // At 0 the first number of an offset points up. So the front edge met the place that was at the bottom while it was next to the roller, or at the top.
    const [far, near] = [0, Math.PI].map((begins) => inked(printOf({ sections: drum(30, 30, [0.06, 0]), limit: LIMIT, u }, { ...page, begins }))[0] ?? [])
    expect(mean(far ?? [])).toBeLessThan(mean(near ?? []))
  })
})

describe('the way that a sheet of paper takes', () => {
  const path: Vec2[] = [[0, 0], [30, 0], [30, 40]]
  it('is as long as the sheet, with every corner in it', () => {
    expect(stationsOf(path, 10, 50)).toEqual([{ at: [10, 0], along: 10 }, { at: [30, 0], along: 30 }, { at: [30, 20], along: 50 }])
  })
  it('stops where the way ends', () => {
    expect(stationsOf(path, 60, 200).at(-1)).toEqual({ at: [30, 40], along: 70 })
    expect(stationsOf(path, 0, 0)).toEqual([])
  })
})
