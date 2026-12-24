import type { Vec2 } from '../engine'

/** Letter widths of Routed Gothic as a share of the text size, for the characters used on drawings. */
const WIDTHS: Record<string, number> = {
  1: 0.344, ' ': 0.281, '.': 0.281, '-': 0.406, '–': 0.5, '⌀': 0.844, '×': 0.625,
  A: 0.672, B: 0.68, C: 0.668, D: 0.68, E: 0.68, F: 0.648, M: 0.811, L: 0.641, R: 0.688, U: 0.695, X: 0.617,
}

export const textWidth = (text: string, size: number): number =>
  [...text].reduce((sum, c) => sum + (WIDTHS[c] ?? 0.656), 0) * size

/** A word in small letters, which are narrower than numbers and capitals. */
export const wordWidth = (text: string, size: number): number => [...text].reduce((sum, c) => sum + ('mw'.includes(c) ? 0.85 : 0.5), 0) * size

/** A line across that has no straight edge, for where a thing is broken off. */
export const wavy = ([x0, y0]: Vec2, [x1, y1]: Vec2, by = 2.4): Vec2[] => {
  const long = Math.hypot(x1 - x0, y1 - y0) || 1
  const [nx, ny] = [-(y1 - y0) / long, (x1 - x0) / long]
  const waves = Math.max(1, Math.round(long / 34))
  return Array.from({ length: 25 }, (_, i) => {
    const u = i / 24
    const off = by * Math.sin(u * 2 * Math.PI * waves)
    return [x0 + (x1 - x0) * u + nx * off, y0 + (y1 - y0) * u + ny * off]
  })
}

/** Breaks a sentence into lines that are no wider than this. */
export function wrap(words: string, width: number, size: number): string[] {
  const lines: string[] = []
  for (const word of words.split(' ')) {
    const longer = [lines.at(-1), word].filter((w) => w !== undefined).join(' ')
    if (lines.length && textWidth(longer, size) <= width) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}
