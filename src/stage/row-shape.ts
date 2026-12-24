import type { SizeLimits, Vec2 } from '../engine'
import type { Kit } from '../parts/machines/kit'

/*
 * Parts in a row between two places. What one of them is off by is far too small to see, so it is drawn larger. All that
 * adds up along the row is drawn larger by the same factor, so what is left over in the picture is that many times what is
 * really left over, and touches when it would really touch.
 */

/** Two colors in turn, so that each part of the row can be told from the next. */
export const CELLS = ['#8fb8a4', '#a9cbb8'] as const

/** One piece of a part that stands in the row: from and to along the row, as shares of how thick the part is there, and its section away from the viewer and up. In real mm. */
export type RowPiece = { along: Vec2; section: readonly Vec2[]; color?: string }

export type RowPlan = {
  /** How much smaller than it is the whole row is drawn. */
  scale: number
  /** Between the two places that hold the ends of the row, and from each of those to where the row starts. */
  span: number
  reach: number
  count: number
  /** How much room may be left over. */
  room: { from: number; to: number }
  /** One part of the row: its pieces, how deep and how high it is, and how high whatever stands out on top of it reaches. */
  cell: { pieces: readonly RowPiece[]; deep: number; high: number; tip: number }
  /** What stands at each end, from above: the left one, across and away from the place that holds it, and how high it is. */
  plate: { outline: readonly Vec2[]; open: readonly { at: Vec2; radius: number }[]; hole: number; high: number }
  /** What it all stands on is this high, in mm on the stage. */
  floor: number
  /** Left out in the handbook, where nothing is made. */
  machine?: Kit | undefined
}

/** One row as it was made: how far apart the two places are, from there to the side that the row touches, left and right, and how thick each part is. In real mm. */
export type RowMade = { span: number; reach: readonly [number, number]; cells: readonly number[] }

/** Where everything is, across the view from the middle, in mm on the stage. */
export type RowDrawn = {
  /** The two places that hold the ends. */
  places: readonly [number, number]
  /** Where the row starts and where it has to end. */
  inside: readonly [number, number]
  /** From and to, for each part that goes in. */
  cells: readonly Vec2[]
  /** What is left over after those. */
  left: number
  /** How thick the first one is that does not go in, if any. */
  out: number | undefined
  /** Where the last part may end, and where it would end if everything went in. */
  allowed: Vec2
  ends: number
}

const FACTORS = [20, 10, 5, 2, 1]
/** No part is drawn thinner than this, in real mm, and no more room than this is left over. */
const [THIN, WIDE] = [9, 64]

export type RowShape = ReturnType<typeof rowShape>

/**
 * `off` is how far the side that the row touches can be from where it belongs, `sizes` how thick one part can be, and
 * `rooms` the least and the most that can be left over.
 */
export function rowShape(plan: RowPlan, { off, sizes, rooms }: { off: number; sizes: SizeLimits; rooms: Vec2 }) {
  const { scale, span, reach, count, room } = plan
  const inside = span - 2 * reach
  const middle = (room.from + room.to) / 2
  /** The thickness that leaves the room halfway between its limits, and how that is drawn. */
  const ideal = (inside - middle) / count
  const base = (k: number) => (inside - k * middle) / count
  const fits = (k: number) => base(k) + k * (sizes.min - ideal) > THIN && k * off < reach - plan.plate.hole / 2 + 0.5 && k * rooms[1] < WIDE && -k * rooms[0] < base(k) + k * (sizes.max - ideal)
  const factor = FACTORS.find(fits) ?? 1

  const thick = (real: number) => scale * Math.max(1, base(factor) + factor * (real - ideal))
  const draw = (made: RowMade): RowDrawn => {
    const half = (scale * (span + factor * (made.span - span))) / 2
    const [first, last] = made.reach.map((r) => scale * (reach + factor * (r - reach))) as [number, number]
    const [from, to] = [-half + first, half - last]
    const cells: Vec2[] = []
    let at = from
    let ends = from
    let out: number | undefined
    for (const real of made.cells) {
      const wide = thick(real)
      ends += wide
      // A hair of overlap is only rounding.
      if (out !== undefined || at + wide > to + 1e-3) { out ??= wide; continue }
      cells.push([at, at + wide])
      at += wide
    }
    return { places: [-half, half], inside: [from, to], cells, left: to - at, out, allowed: [to - scale * factor * room.to, to - scale * factor * room.from], ends }
  }
  return { plan, factor, draw, thick }
}

/** How a part stands that does not go in: where its bottom left corner is, and how far it leans to the left. */
export type Perch = { at: Vec2; lean: number }

/**
 * The gap starts at `from` and is `left` wide. `low` is the top of the part to its left and `high` that of the plate to
 * its right. What stands out on top of the part to the left is `tip` high, and ends `inset` before the gap.
 */
export function perchOn({ from, left, low, high, tip, inset }: { from: number; left: number; low: number; high: number; tip: number; inset: number }, wide: number): Perch {
  const step = high - low
  const least = Math.atan2(step, Math.max(left, 1e-6))
  // With one corner down in the gap, its side leans on the part to the left and its bottom on the plate.
  const lean = least + 0.14
  if (lean < 0.7 && left * Math.cos(lean) + step * Math.sin(lean) < wide) {
    const down = left * Math.sin(lean) - step * Math.cos(lean)
    return { at: [from + down * Math.sin(lean), low - down * Math.cos(lean)], lean }
  }
  // The gap is too narrow for that, so it stands across it.
  const flat = Math.atan2(step - tip, left + inset)
  const back = Math.max(left + inset + 0.1 * wide, 0.6 * wide)
  return { at: [from + left - back * Math.cos(flat), high - back * Math.sin(flat)], lean: flat }
}

/** Its highest corner, once it leans. */
export function topOfPerch({ at: [u, z], lean }: Perch, wide: number, tall: number): Vec2 {
  const [c, s] = [Math.cos(lean), Math.sin(lean)]
  const corners: Vec2[] = [[u - tall * s, z + tall * c], [u + wide * c - tall * s, z + wide * s + tall * c]]
  return corners.reduce((a, b) => (b[1] > a[1] ? b : a))
}
