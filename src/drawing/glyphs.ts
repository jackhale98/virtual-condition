/** Letter widths of Routed Gothic as a share of the text size, for the characters used on drawings. */
const WIDTHS: Record<string, number> = {
  1: 0.344, ' ': 0.281, '.': 0.281, '-': 0.406, '–': 0.5, '⌀': 0.844, '×': 0.625,
  A: 0.672, B: 0.68, C: 0.668, D: 0.68, E: 0.68, F: 0.648, M: 0.811, L: 0.641, R: 0.688, U: 0.695, X: 0.617,
}

export const textWidth = (text: string, size: number): number =>
  [...text].reduce((sum, c) => sum + (WIDTHS[c] ?? 0.656), 0) * size
