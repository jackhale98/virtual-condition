import type { Vec2 } from '../engine'
import { gearOutline, meshing } from '../parts/gears'
import { type GearPair, pitchRadii } from '../parts/machines'
import { formatLimits, formatMm } from './format'
import { textWidth } from './glyphs'
import type { Box } from './layout'

export type GearsLayout = {
  text: number
  gears: { at: Vec2; outline: Vec2[]; pitch: number; bearing: number; shaft: number }[]
  /** Between the two shafts. */
  distance: { from: Vec2; to: Vec2; at: number; text: string }
  /** What each gear is, under it. */
  names: { x: number; y: number; lines: [string, string] }[]
  notes: { x: number; y: number; lines: string[] }
  /** Around everything that is written. */
  boxes: Record<string, Box>
}

const [EDGE, ROW] = [14, 1.38]

/** Breaks a sentence into lines that are no wider than this. */
function wrap(words: string, width: number, size: number): string[] {
  const lines: string[] = []
  for (const word of words.split(' ')) {
    const longer = [lines.at(-1), word].filter((w) => w !== undefined).join(' ')
    if (lines.length && textWidth(longer, size) <= width) lines[lines.length - 1] = longer
    else lines.push(word)
  }
  return lines
}

/** The sheet of a pair of gears, seen from above, with the first one on the left as it is on the bench. */
export function layoutGears(machine: GearPair, width: number, height: number): GearsLayout {
  const { module, teeth, distance, limit, bearing, carries } = machine
  const text = Math.min(16, Math.max(12, Math.min(width / 34, height / 22)))
  const row = text * ROW
  const [a, b] = pitchRadii(machine)
  const notes = [
    `Too close, and the teeth bind. Too far apart, and ${carries ? 'the gripper twitches' : 'they rattle'}.`,
    `Module ${formatMm(module)}. The ⌀${bearing.min === bearing.max ? formatMm(bearing.min) : formatLimits(bearing)} bearings center themselves in the bores, whatever their size.`,
  ].flatMap((n) => wrap(n, width - 2 * EDGE, text))

  const [above, below] = [text + 34, 2 * row + 12 + notes.length * row + EDGE]
  const [wide, high] = [a + distance + b + 2 * module, 2 * (b + module)]
  const scale = Math.min((width - 2 * EDGE) / wide, (height - above - below) / high)
  const middle = above + (scale * high) / 2
  const left = (width - scale * wide) / 2 + scale * (a + module)
  const centers: [Vec2, Vec2] = [[left, middle], [left + scale * distance, middle]]
  const rest = meshing([0, 0], [distance, 0], teeth[1])
  const gears = centers.map((at, i) => {
    const [c, s] = [Math.cos(rest[i as 0 | 1]), Math.sin(rest[i as 0 | 1])]
    return {
      at, pitch: scale * (i ? b : a), bearing: (scale * bearing.min) / 2, shaft: scale * 5,
      outline: gearOutline(teeth[i as 0 | 1], module, 0.15).map(([x, y]): Vec2 => [at[0] + scale * (x * c - y * s), at[1] - scale * (x * s + y * c)]),
    }
  })
  const under = middle + (scale * high) / 2 + text + 4
  // On a small sheet the shafts are closer together than the words are wide.
  const between = (centers[0][0] + centers[1][0]) / 2
  const names = ([['Crank', teeth[0]], [carries ? 'Gripper' : 'Output', teeth[1]]] as const).map(([name, n], i) => {
    const lines: [string, string] = [name, `${n} teeth`]
    const half = Math.max(...lines.map((l) => textWidth(l, text))) / 2 + 6
    return { x: i ? Math.max(centers[1][0], between + half) : Math.min(centers[0][0], between - half), y: under, lines }
  })
  const words = `${formatMm(distance)} ±${formatMm(limit)}`
  const line = above - 14
  const note = { x: EDGE, y: height - EDGE - (notes.length - 1) * row, lines: notes }
  const box = (x: number, baseline: number, lines: readonly string[], anchor: 0 | 0.5): Box => {
    const w = Math.max(...lines.map((l) => textWidth(l, text)))
    return { x: x - anchor * w, y: baseline - text, width: w, height: (lines.length - 1) * row + text + 4 }
  }
  return {
    text, gears, names, notes: note,
    distance: { from: centers[0], to: centers[1], at: line, text: words },
    boxes: {
      distance: box(between, line - 9, [words], 0.5),
      first: box(names[0]?.x ?? 0, under, names[0]?.lines ?? [], 0.5), second: box(names[1]?.x ?? 0, under, names[1]?.lines ?? [], 0.5),
      notes: box(note.x, note.y, notes, 0), gears: { x: (width - scale * wide) / 2, y: above, width: scale * wide, height: scale * high },
    },
  }
}
export const LINE = ROW
