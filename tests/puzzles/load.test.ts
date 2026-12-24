import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { requireFeature } from '../../src/engine'
import { isKit } from '../../src/parts/machines'
import { answerToPart, loadPuzzle, ofThickness } from '../../src/puzzle/load'

const read = (id: string) => readFileSync(join(import.meta.dirname, `../../puzzles/${id}/puzzle.yaml`), 'utf8')
const change = (text: string, from: string | RegExp, to: string) => { const changed = text.replace(from, to); if (changed === text) throw new Error(`Nothing to change: ${String(from)}`); return changed }
const [bucket, reactor, brake] = [read('p01-bucket-pin'), read('p02-control-rod'), read('p06-brake-disc')]

describe('a machine takes its numbers from the parts and from what must hold', () => {
  it('so nothing has to be written twice', () => {
    for (const text of [bucket, reactor, brake]) {
      const { machine } = loadPuzzle(text)
      expect(machine && isKit(machine)).toBe(true)
    }
    const machine = loadPuzzle(change(brake, 'from: 9.9, to: 10.1 }', 'from: 9.7, to: 10.3 }')).machine
    expect(machine && isKit(machine) ? machine.sheet.notes.join(' ') : '').toContain('9.7 to 10.3 thick')
  })

  it('and says what is missing', () => {
    expect(() => loadPuzzle(change(brake, /^ {2}- thickness_within.*\n/m, ''))).toThrow(/thickness_within/)
    const noLimit = change(bucket, /^ {2}- max_clearance.*\n/m, '')
    expect(() => loadPuzzle(noLimit)).toThrow(/max_clearance/)
  })
})

describe('the ends of a rod, which are only drawn', () => {
  it('can only be wider than the rod where the rod does not have to follow', () => {
    expect(() => loadPuzzle(change(bucket, /foot: \[\[0, [\d.]+\], \[2\.5, [\d.]+\]\]/, 'foot: [[0, 17.5], [2.5, 21]]'))).toThrow(/foot/)
    // The head of a pin stays outside, but a control rod goes all the way into its tube.
    expect(() => loadPuzzle(bucket)).not.toThrow()
    expect(() => loadPuzzle(change(reactor, /\[11, [\d.]+\]/, '[11, 7.6]'))).toThrow(/tube/)
  })
})

describe('a disc with holes', () => {
  it('has as many as its drawing says, spread evenly and turned', () => {
    const { looks } = loadPuzzle(brake).problem.reference
    const holes = looks && 'holes' in looks ? looks.holes : []
    expect(holes).toHaveLength(1 + 4 + 3 * 12)
    const bolts = holes.filter((h) => Math.abs(h.radius - 5.25) < 1e-9)
    expect(bolts.map(({ at }) => Number(Math.hypot(...at).toFixed(6)))).toEqual([38.7, 38.7, 38.7, 38.7])
    expect(bolts[0]?.at[0]).toBeCloseTo(bolts[0]?.at[1] ?? NaN, 9)
  })
})

describe('a size that the player sets', () => {
  it('can be a thickness, and the outside is then as high as that', () => {
    const puzzle = loadPuzzle(brake)
    const part = answerToPart(puzzle, { size: { min: 9.7, max: 9.85 } })
    expect(requireFeature(part, 'top', 'slab').size).toEqual({ min: 9.7, max: 9.85 })
    const outside = requireFeature(puzzle.problem.reference, 'outside', 'cylinders')
    expect(requireFeature(part, 'outside', 'cylinders')).toEqual({ ...outside, height: { min: 9.7, max: 9.85 } })
    expect([ofThickness(puzzle), ofThickness(loadPuzzle(bucket))]).toEqual([true, false])
  })

  it('stays as it is drawn when the answer says nothing about it', () => {
    expect(requireFeature(answerToPart(loadPuzzle(brake), {}), 'top', 'slab').size).toEqual({ min: 9.8, max: 10.2 })
  })
})
