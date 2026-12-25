import { indicatorMovement, type Section } from '../engine'
import type { Printed } from '../parts/machines/kit'
import { sectionAt, turned } from './shaft-shape'

/** A drum that prints: its surface, how far that may move before the page shows it, and where along the view it is. */
export type Prints = { sections: readonly Section[]; limit: number; u: readonly [number, number] }
/** How dark a page is at each of its dots, from 0 for white to 1. Rows run from its front edge back, and each row from the left to the right. */
export type Tones = { across: number; down: number; tones: Float32Array }

/** How far apart the dots are, as drawn: across the page, and down it. The page is looked at from low in front, so they are longer than wide. */
const [DOT, ROW] = [2.6, 4.2] as const
/** What an even gap prints, and how much darker and paler it can get than that. */
const [EVEN, DARKER, PALER] = [0.34, 0.5, 0.31] as const

/** How well a page shows that the gap changes this much. Up to the limit nobody sees it. Over that, it is plain at once and gets stronger. */
export const seenAt = (movement: number, limit: number): number => (movement <= limit + 1e-6 ? (0.07 * movement) / limit : 0.5 + 0.5 * Math.min(1, (movement - limit) / limit))

/**
 * How much each of two things shows on one page: the band at every turn, and the change from side to side. One that is
 * small enough by itself hardly shows next to the one that isn't, though the two add up.
 */
export function sharesOf(ring: number, taper: number, limit: number): { ring: number; taper: number } {
  const plain = (by: number) => { const t = Math.max(0, Math.min(1, (by / limit - 0.6) / 0.8)); return 0.02 + t * t * (3 - 2 * t) }
  const [a, b] = [plain(ring), plain(taper)]
  const most = Math.max(a, b)
  return { ring: Math.max(0.15, a / most), taper: Math.max(0.15, b / most) }
}

/**
 * What the drum puts on the paper. Toner jumps to it from a roller above it, and where the drum comes nearer to that
 * roller more gets across. Half a turn later that place is at the bottom, and the toner goes on to the paper.
 */
export function printOf({ sections, limit, u: [from, to] }: Prints, { sheet: { wide, long, margin }, round, begins }: Pick<Printed, 'sheet' | 'round' | 'begins'>): Tones {
  const [across, down] = [Math.round(wide / DOT), Math.round(long / ROW)]
  const [whole, ring] = [indicatorMovement(sections, 'whole-surface'), indicatorMovement(sections, 'any-one-section')]
  const radii = sections.map((s) => s.size / 2)
  const [large, small] = [Math.max(...radii), Math.min(...radii)]
  const shares = sharesOf(ring, large - small, limit)
  const seen = seenAt(whole, limit)
  /** The most that both together can be off the middle, so that the darkest and the palest place use all the ink there is. */
  const most = (shares.taper * (large - small) + shares.ring * ring) / 2
  const tones = new Float32Array(across * down)
  for (let i = 0; i < across; i++) {
    const x = ((i + 0.5) / across - 0.5) * wide
    if (Math.abs(x) > wide / 2 - margin) continue
    const { size, offset } = sectionAt(sections, (x - from) / (to - from))
    for (let row = 0; row < down; row++) {
      const back = ((row + 0.5) / down) * long
      if (back < margin || back > long - margin) continue
      const up = turned(offset, begins + (2 * Math.PI * back) / round - Math.PI)[1]
      const near = most > 1e-9 ? (shares.taper * (size / 2 - (large + small) / 2) + shares.ring * up) / most : 0
      tones[row * across + i] = EVEN + near * seen * (near > 0 ? DARKER : PALER)
    }
  }
  return { across, down, tones }
}
