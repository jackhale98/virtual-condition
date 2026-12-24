import { describe, expect, it } from 'vitest'
import { layersOf, openingsOf, outlineOf } from '../../src/parts/built'
import { answerToPart, loadPuzzle } from '../../src/puzzle/load'
import { bent, edgeOf, flexible, lying, type Pieces } from '../../src/stage/faced-shape'
import { lieDown } from '../../src/stage/slab-shape'
import type { Solid } from '../../src/stage/solids'
import { onBench, RIGHT } from '../../src/stage/view'
import { towardViewer } from '../../src/stage/scenery'
import { HEAD } from '../fixtures/cylinder-head'
import { volume } from './volume'

const part = answerToPart(loadPuzzle(HEAD), {})
const pieces: Pieces = { layers: layersOf(part) ?? [], openings: openingsOf(part), size: [160, 92] }
const cut = { through: [0, 0] as const, toward: towardViewer(RIGHT) }
const area = (points: readonly (readonly [number, number])[]) => points.reduce((sum, [x, y], i) => { const [u, v] = points[(i + 1) % points.length] ?? [0, 0]; return sum + (x * v - u * y) / 2 }, 0)
const round = (r: number) => 36 * r * r * Math.sin(Math.PI / 36)
const heights = ({ body, section }: Solid) => [body, ...(section ? [section] : [])].flatMap((g) => { const p = g.getAttribute('position'); return Array.from({ length: p.count }, (_, i): [number, number] => [p.getX(i) * RIGHT[0] + p.getY(i) * RIGHT[1], p.getZ(i)]) })

describe('a part made from pieces that lies on its back', () => {
  /** Every piece, less the pockets, and the bolt holes where they go through it. The upper pieces are clear of the bolts at the ends. */
  const whole = pieces.layers.reduce((sum, l) => sum + area(outlineOf(l)) * (l.to - l.from), 0)
  const bolts = (l: { from: number; to: number }, n: number) => n * round(4.5) * (l.to - l.from)
  const [base, neck, fin, top] = pieces.layers as [Pieces['layers'][number], Pieces['layers'][number], Pieces['layers'][number], Pieces['layers'][number]]
  const metal = whole - 2 * round(26) * 10 - 2 * round(5) * 35 - bolts(base, 6) - bolts(neck, 0) - bolts(fin, 6) - bolts(top, 0)

  it('is closed all round, with every opening in it', () => { expect(volume(lying(pieces, 45))).toBeCloseTo(metal, -1) })
  it('stays closed in strips, so that it can be bent', () => { expect(volume(flexible(pieces, 45))).toBeCloseTo(metal, -1) })
  it('is half as much once it is cut along its middle', () => {
    const half = lying(pieces, 45, cut)
    expect(half.section).toBeDefined()
    expect(volume(half) / metal).toBeCloseTo(0.5, 2)
  })

  it('keeps every height under the face it is bent to, and the back on the bench', () => {
    const face = (u: number) => 45 - (u / 80) ** 2 * 5
    for (const solid of [flexible(pieces, 45), flexible(pieces, 45, cut)]) {
      const now = heights(bent(solid, (u, z) => (z / 45) * face(u)))
      const [low, high, over] = now.reduce(([a, b, c], [u, z]) => [Math.min(a, z), Math.max(b, z), Math.max(c, z - face(u))], [Infinity, -Infinity, -Infinity])
      expect([low, high]).toEqual([expect.closeTo(0, 6), expect.closeTo(45, 1)])
      expect(over).toBeLessThan(1e-3)
    }
  })

  it('has few enough triangles to follow a slider', () => { expect(flexible(pieces, 45).body.getAttribute('position').count).toBeLessThan(200_000) })

  it('lies the way its drawing shows it: side B toward the viewer, and side C on the left', () => {
    const on = lieDown({ size: [160, 92] })
    expect(on([80, 46]).map((n) => Math.abs(n) < 1e-9)).toEqual([true, true])
    expect(on([160, 0])).toEqual(onBench([80, -46]))
    expect(edgeOf(pieces).length).toBeGreaterThan(60)
  })
})
