import { formatMm } from '../drawing/format'

const RANGES = [0.6, 1.2, 3, 6, 12, 30, 60, 100]

/** The end of the tolerance rule. It only grows when a larger value is typed. */
export const drawingMax = (value: number): number => RANGES.find((r) => value <= r + 1e-9) ?? 100

/** How high a zone can be slid above the face of a part this thick, in what steps, and how high it starts. A higher one can be typed. */
export function heightScale(thickness: number): { max: number; step: number; first: number } {
  const max = Number((1.5 * thickness).toPrecision(2))
  const step = [0.5, 1, 2, 5, 10].findLast((s) => s <= max / 48) ?? 0.5
  return { max, step, first: 10 * step }
}

export type Tick = { value: number; label?: string }

/** Ticks for a rule from `min` to `max`, with a number on every fifth one. A rule that counts whole things has only those. */
export function ticks(min: number, max: number, step = 0): Tick[] {
  if (step === 1) return Array.from({ length: max - min + 1 }, (_, i) => ({ value: min + i, label: String(min + i) }))
  const rough = (max - min) / 7
  const power = 10 ** Math.floor(Math.log10(rough) + 1e-9)
  const major = [1, 2, 5, 10].map((m) => m * power).find((m) => m >= rough * (1 - 1e-9)) ?? 10 * power
  const minor = major / 5
  const [from, to] = [Math.ceil(min / minor - 1e-6), Math.floor(max / minor + 1e-6)]
  return Array.from({ length: to - from + 1 }, (_, i) => {
    const n = from + i
    return { value: n * minor, ...(n % 5 === 0 && { label: formatMm(n * minor) }) }
  })
}

/** Room for the name of a step on the release bar, in pixels. */
const STEP_ROOM = 50

/**
 * Where a moment of the release is on its bar, from 0 to `duration`, and back. A short step gets at least the room that
 * its name takes, or an equal share if the bar is too small for that. What is left is shared out by how long each takes.
 */
export function stepScale(stops: readonly { at: number }[], duration: number, width: number) {
  const ends = [0, ...stops.map((s) => s.at)]
  const least = Math.min(STEP_ROOM / Math.max(1, width), 1 / Math.max(1, stops.length)) * duration
  const spare = duration - least * stops.length
  const places = ends.map((end, i) => i * least + (duration > 0 ? (end / duration) * spare : 0))
  const between = (from: readonly number[], to: readonly number[]) => (v: number): number => {
    const i = Math.max(1, from.findIndex((end, k) => k > 0 && v <= end))
    const [a, b, p, q] = [from[i - 1] ?? 0, from[i] ?? duration, to[i - 1] ?? 0, to[i] ?? duration]
    if (v >= (from.at(-1) ?? duration)) return to.at(-1) ?? duration
    return b > a ? p + ((v - a) / (b - a)) * (q - p) : p
  }
  return { place: between(ends, places), time: between(places, ends) }
}
