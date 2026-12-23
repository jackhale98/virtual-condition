import { formatMm } from '../drawing/format'

const RANGES = [0.6, 1.2, 3, 6, 12, 30, 60, 100]

/** The end of the tolerance rule. It only grows when a larger value is typed. */
export const drawingMax = (value: number): number => RANGES.find((r) => value <= r + 1e-9) ?? 100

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
