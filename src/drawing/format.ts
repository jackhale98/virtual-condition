import type { SizeLimits } from '../engine'

/** Metric drawing style: a zero before the point, and no zeros after the last digit that matters. */
export function formatMm(value: number): string {
  return String(Math.round(value * 1000) / 1000)
}

/** To the nearest 0.01. Rounding away what is left over from the arithmetic first makes every 0.125 a 0.13. */
export const toHundredth = (value: number): number => Math.round(Math.round(value * 1e5) / 1000) / 100

/** A pair of limits is written with the same number of decimal places. */
export function formatLimits({ min, max }: SizeLimits): string {
  const texts = [formatMm(min), formatMm(max)]
  const places = Math.max(...texts.map((t) => t.split('.')[1]?.length ?? 0))
  return `${min.toFixed(places)}–${max.toFixed(places)}`
}

/** Limits an equal amount either side of a size, such as 14 ±0.2. */
export const formatAbout = ({ min, max }: SizeLimits): string => `${formatMm((min + max) / 2)} ±${formatMm((max - min) / 2)}`

export type Read<T> = { value: T } | { problem: string }

/** The largest tolerance, and the highest that a zone can stand above a face. */
export const [MOST, HIGHEST] = [99.999, 999.999]

/** Reads what a person types for a length. Forgiving about a comma, a missing zero, ⌀ and mm. */
export function readMm(text: string, most = MOST): Read<number> {
  const plain = text.replace(/[⌀øØ\s]/g, '').replace(/mm$/i, '').replace(',', '.')
  if (plain === '') return { problem: 'Type a value in mm.' }
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(plain)) return { problem: 'That is not a number.' }
  const value = Number(plain)
  if (value < 0 || value > most) return { problem: `Use a value from 0 to ${most}.` }
  if ((plain.split('.')[1] ?? '').replace(/0+$/, '').length > 3) return { problem: 'The finest step is 0.001.' }
  return { value }
}

/** Reads a count such as 4X. Empty means no count, which is allowed while editing. */
export function readCount(text: string): Read<number | undefined> {
  const plain = text.replace(/\s/g, '').replace(/x$/i, '')
  if (plain === '') return { value: undefined }
  return /^[1-9]\d?$/.test(plain) ? { value: Number(plain) } : { problem: 'Type a whole number, such as 4X.' }
}
