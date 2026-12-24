import type { Segment, Slab, SlabState } from '../model/types'
import { EPSILON } from './conform'

export type SlabFrame = { characteristic: 'flatness' | 'parallelism'; /** Whether the frame points at the face, and not at the dimension. */ surface: boolean; segment: Segment }

/** Places across the part, from one side to the other, as shares of half its width. */
export const ACROSS_SLAB = [-1, -0.5, 0, 0.5, 1] as const

/**
 * The distance between two parallel lines that just hold everything between these heights, tilted to be as
 * close together as they can. One of the two then always touches at two places, so only those tilts are tried.
 */
function narrowest(high: readonly number[], low: readonly number[]): number {
  let best = Infinity
  const last = high.length - 1
  const at = (list: readonly number[], i: number) => list[i] as number
  const tried = (slope: number) => {
    let [top, bottom] = [-Infinity, Infinity]
    for (let i = 0; i <= last; i++) {
      top = Math.max(top, at(high, i) - slope * i)
      bottom = Math.min(bottom, at(low, i) - slope * i)
    }
    best = Math.min(best, top - bottom)
  }
  for (let i = 0; i < last; i++) {
    for (let j = i + 1; j <= last; j++) {
      tried((at(high, j) - at(high, i)) / (j - i))
      tried((at(low, j) - at(low, i)) / (j - i))
    }
  }
  return best
}

/** How flat a face is, from its heights at evenly spaced places. */
export const flatWidth = (heights: readonly number[]): number => narrowest(heights, heights)

/** The distance between the two parallel planes that hold a plate best, whichever of its sides is up. */
export const heldBetween = ({ face, back }: SlabState): number => ((back[0] ?? NaN) > (face[0] ?? NaN) ? narrowest(back, face) : narrowest(face, back))

const range = (heights: readonly number[]) => Math.max(...heights) - Math.min(...heights)

/** Would inspection accept this plate? `slack` is only there for rounding. */
export function inspectSlab({ size: { min, max } }: Slab, frames: readonly SlabFrame[], { face, back }: SlabState, slack = EPSILON): boolean {
  const thick = face.map((h, i) => Math.abs(h - (back[i] ?? NaN)))
  if (!thick.every((t) => t >= min - slack && t <= max + slack)) return false
  const middle = frames.find((f) => !f.surface)?.segment
  // By Rule #1 it has to fit between two perfect planes at its largest size. Flatness on the dimension replaces that.
  const envelope = heldBetween({ face, back })
  if (!middle && envelope > max + slack) return false
  // At MMC both faces together stay between two planes that are never further apart than the virtual condition.
  if (middle && (middle.modifier === 'M' ? envelope > max + middle.value + slack : flatWidth(face.map((h, i) => (h + (back[i] ?? NaN)) / 2)) > middle.value + slack)) return false
  return slabMiss(frames, { face, back }) <= slack
}

/** How far a face is past the frame on it that it misses by the most. Negative when all are met. */
export const slabMiss = (frames: readonly SlabFrame[], { face }: SlabState): number =>
  // The back stands on the datum, so its heights are already measured from there.
  Math.max(-Infinity, ...frames.filter((f) => f.surface).map(({ characteristic, segment: { value } }) => (characteristic === 'flatness' ? flatWidth(face) : range(face)) - value))

/** How far a thickness is outside its limits, where it is the furthest. Negative when it is within them everywhere. */
export const sizeMiss = ({ min, max }: Slab['size'], { face, back }: SlabState): number =>
  Math.max(...face.map((h, i) => { const thick = Math.abs(h - (back[i] ?? NaN)); return Math.max(thick - max, min - thick) }))

export type SlabWhat = 'gap' | 'variation'
/** What the requirement measures on one plate. */
export const measured = (what: SlabWhat, { face }: SlabState): number => (what === 'gap' ? flatWidth(face) : range(face))

/** The worst that the size and the frames allow together. */
export function slabClosedForm({ size: { min, max }, from }: Slab, frames: readonly SlabFrame[], what: SlabWhat, limit: number): number {
  const spread = max - min
  const middle = frames.find((f) => !f.surface)?.segment
  // Standing on a flat face, the size limits are all that the other one gets from the thickness.
  const bySize = from !== undefined || !middle ? spread : middle.modifier === 'M' ? middle.value + spread : middle.value + spread / 2
  // A flat face can still be tilted, so flatness says nothing about how much its height varies.
  const byFrames = frames.filter((f) => f.surface && (what === 'gap' || f.characteristic === 'parallelism')).map((f) => f.segment.value)
  return limit - Math.min(bySize, ...byFrames)
}

/** A plate that bends by `bow`, is thicker in its middle by `swell` and toward one side by `tilt`. */
export function plateLike({ from }: Pick<Slab, 'from'>, { size, bow = 0, swell = 0, tilt = 0 }: { size: number; bow?: number; swell?: number; tilt?: number }): SlabState {
  const thick = ACROSS_SLAB.map((u) => size + swell * (1 - u * u) + (tilt * u) / 2)
  if (from !== undefined) return { face: thick.map((t, i) => t + bow * (1 - (ACROSS_SLAB[i] ?? 0) ** 2)), back: thick.map(() => 0) }
  const half = ACROSS_SLAB.map((u, i) => [bow * (1 - u * u), (thick[i] ?? 0) / 2] as const)
  // The part rests on the rim of its own face.
  const foot = Math.min(...half.map(([m, t]) => m - t))
  return { face: half.map(([m, t]) => m - t - foot), back: half.map(([m, t]) => m + t - foot) }
}

type Shape = Required<Parameters<typeof plateLike>[1]>
export type WorstSlab = { margin: number; limit: number; state: SlabState }

/** The largest value, from zero up, that inspection still accepts. */
function furthest(accepted: (value: number) => boolean): number {
  let [low, high] = [0, 1]
  while (accepted(high)) high *= 2
  for (let i = 0; i < 32; i++) {
    const at = (low + high) / 2
    if (accepted(at)) low = at
    else high = at
  }
  return low
}

/** How far a plate of this size may still tilt, or how far one with this tilt may bend. A negative `way` bends the middle toward its own face. */
export const slabRoom = (slab: Slab, frames: readonly SlabFrame[], { size, tilt }: { size: number; tilt?: number }, way: 1 | -1 = 1): number =>
  furthest((value) => inspectSlab(slab, frames, plateLike(slab, tilt === undefined ? { size, tilt: value } : { size, tilt, bow: way * value })))

const SIZES = 5
/** Nothing, half and all of a value, or nothing alone where there is no room for more. */
const shares = (value: number): number[] => (value < 1e-7 ? [0] : [0, value / 2, value])
const BOTH = [1, -1] as const

/** For several sizes, plates with swells, tilts and bends up to where inspection stops them. It knows nothing of the formulas. */
export function legalPlates(slab: Slab, frames: readonly SlabFrame[], slack?: number): { shape: Shape; state: SlabState }[] {
  const { min, max } = slab.size
  const upTo = (make: (value: number) => Parameters<typeof plateLike>[1]) => furthest((value) => inspectSlab(slab, frames, plateLike(slab, make(value)), slack))
  const found: { shape: Shape; state: SlabState }[] = []
  for (let i = 0; i < SIZES; i++) {
    const size = i === 0 ? max : max - ((max - min) * i) / (SIZES - 1)
    for (const way of BOTH) for (const s of shares(upTo((v) => ({ size, swell: way * v })))) {
      const swell = way * s
      for (const tilt of shares(upTo((v) => ({ size, swell, tilt: v })))) {
        for (const bow of [0, ...BOTH.map((side) => side * upTo((v) => ({ size, swell, tilt, bow: side * v })))]) {
          const shape = { size, swell, tilt, bow }
          found.push({ shape, state: plateLike(slab, shape) })
        }
      }
    }
  }
  return found
}

/** The worst of those plates, and of equally bad ones the one that is the least `mixed`. */
function searchPlates(slab: Slab, frames: readonly SlabFrame[], marginOf: (state: SlabState) => number, mixed: (shape: Shape) => number): { margin: number; state: SlabState } {
  const found = legalPlates(slab, frames).map(({ shape, state }) => ({ margin: marginOf(state), state, mixed: mixed(shape) }))
  const least = Math.min(...found.map((f) => f.margin))
  // Inspection rounds in its own favor each time it is asked, so the same result can come out a few roundings apart.
  const [worst] = found.filter((f) => f.margin < least + 4 * EPSILON).sort((a, b) => Math.round((a.mixed - b.mixed) * 1e4))
  if (!worst) throw new Error('No plate was tried')
  return { margin: least, state: worst.state }
}

/** The worst face. Of equally bad ones it is the plainest: a middle that sticks out, or a wedge. */
export function searchSlab(slab: Slab, frames: readonly SlabFrame[], what: SlabWhat, limit: number): WorstSlab {
  const mixed = ({ bow, swell, tilt }: Shape) => Math.abs(swell) + (what === 'gap' ? tilt + Math.max(0, bow) : Math.abs(bow))
  return { ...searchPlates(slab, frames, (state) => limit - measured(what, state), mixed), limit }
}

/** What a part goes into: the thickest that does, and the thinnest that still works there. */
export type Between = { from: number; to: number }
/** `thick` is how thick the part is at the place that decides. */
export type WorstThickness = Between & { margin: number; thick: number; state: SlabState }

/** Its other face is flat on what it stands on, so its height at each place is also its thickness there. */
const thicknessOf = ({ face }: SlabState, { from, to }: Between) => {
  const [least, most] = [Math.min(...face), Math.max(...face)]
  return to - most < least - from ? { thick: most, margin: to - most } : { thick: least, margin: least - from }
}

const standing = ({ id, from }: Slab) => { if (from === undefined) throw new Error(`How thick "${id}" is can only be checked on a part that stands on its other face`) }

export const thicknessClosedForm = (slab: Slab, { from, to }: Between): number => {
  standing(slab)
  return Math.min(to - slab.size.max, slab.size.min - from)
}

export function searchThickness(slab: Slab, frames: readonly SlabFrame[], between: Between): WorstThickness {
  standing(slab)
  const { margin, state } = searchPlates(slab, frames, (s) => thicknessOf(s, between).margin, ({ bow, swell, tilt }) => Math.abs(swell) + tilt + Math.abs(bow))
  return { ...between, margin, thick: thicknessOf(state, between).thick, state }
}

export const thicknessWorks = (state: SlabState, between: Between): boolean => thicknessOf(state, between).margin >= -EPSILON
