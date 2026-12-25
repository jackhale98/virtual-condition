import type { Vec2 } from '../engine'
import { inAir, wingAround, type WingInAir } from '../parts/machines/wing'
import { skinAt } from '../parts/skins'
import { formatMm } from './format'
import { textWidth, wrap } from './glyphs'
import type { Box } from './layout'

/** One kind of step, seen close up: the skin before it and after it, and how high it may be. */
export type AirStep = { name: { text: string; at: Vec2 }; skin: Vec2[]; air: Vec2[][]; size: { at: number; from: number; to: number; text: string; x: number }; extensions: [Vec2, Vec2][] }
export type AirLayout = {
  /** The size it was laid out at. A sheet too small for all of it is laid out larger, and then drawn smaller. */
  width: number
  height: number
  text: number
  /** The slice of the wing, its panel, and the air over it. */
  wing: Vec2[]
  panel: Vec2[]
  gaps: [Vec2, Vec2][]
  streams: Vec2[][]
  called: { text: string; at: Vec2; anchor: 'start' | 'end'; leader?: [Vec2, Vec2] }[]
  steps: AirStep[]
  notes: { x: number; y: number; lines: string[] }
  boxes: Record<string, Box>
}
const [EDGE, LINE, GAP] = [14, 1.38, 26]
/** How far above the skin each stream runs, as a share of the length of the panel. */
const STREAMS = [0.055, 0.12, 0.19]

/** The sheet that says what the air needs: the wing with the panel in it, and the two kinds of step. */
export function layoutAir(machine: WingInAir, width: number, height: number): AirLayout {
  for (let zoom = 1; zoom > 0.1; zoom *= 0.95) {
    const made = airSheet(machine, width / zoom, height / zoom)
    if (made) return made
  }
  throw new Error(`There is no room for the air on a sheet of ${width} × ${height}`)
}

function airSheet({ shape, opening, steps }: WingInAir, width: number, height: number): AirLayout | undefined {
  const { into, down } = inAir(steps)
  const text = Math.min(16, Math.max(12, Math.min(width / 34, height / 22)))
  const row = text * LINE
  const notes = ['A step that is any higher makes the air break away from the skin behind it.', 'Both are measured square to the skin, with the panel on its landing and against the front of the opening.'].flatMap((n) => wrap(n, width - 2 * EDGE, text))
  const { upper, lower, floor } = wingAround(shape)
  const [x0, x1] = [Math.min(...upper.map((p) => p[0])), Math.max(...upper.map((p) => p[0]))]
  const l = shape.long
  const tall = shape.crest[1] + 0.21 * l - floor
  const bottom = EDGE + notes.length * row + 10
  const room = height - bottom - 8 - text
  // The wing has the upper part of the sheet, and the two steps are side by side under it.
  const scale = Math.min((width - 2 * EDGE) / (x1 - x0), (room * 0.5) / tall)
  const wide = (x1 - x0) * scale
  const left = (width - wide) / 2
  const skyline = 8 + text + Math.max(0, room * 0.5 - tall * scale) * 0.4
  const seen = ([x, y]: Vec2): Vec2 => [left + (x - x0) * scale, skyline + (shape.crest[1] + 0.21 * l - y) * scale]
  const along = (from: number, to: number) => Array.from({ length: 17 }, (_, i): Vec2 => { const x = from + ((to - from) * i) / 16; return [x, skinAt(shape, x)] })
  const boxes: Record<string, Box> = { wing: { x: left, y: skyline, width: wide, height: tall * scale } }

  // The air runs level until it is over the front of the panel, and then along the skin.
  const streams = STREAMS.map((above) => Array.from({ length: 40 }, (_, i): Vec2 => {
    const x = x0 + ((x1 - x0) * i) / 39
    return seen([x, above * l + skinAt(shape, Math.max(x, 0.1 * l))])
  }))
  const called: AirLayout['called'] = [
    { text: 'Air', at: [left, (streams.at(-1)?.[0]?.[1] ?? 0) - 7], anchor: 'start' },
    { text: 'Your panel', at: seen([0.5 * l, floor + 0.075 * l]), anchor: 'start', leader: [seen([0.46 * l, floor + 0.11 * l]), seen([0.4 * l, skinAt(shape, 0.4 * l) - 0.03 * l])] },
  ]
  for (const c of called) boxes[c.text] = { x: c.at[0], y: c.at[1] - text, width: textWidth(c.text, text), height: text + 4 }

  // ---- the two kinds of step ----
  // Whatever height is left over is shared out around them.
  const free = Math.max(0, height - bottom - skyline - tall * scale - 10 - 136)
  const top = skyline + tall * scale + 10 + free * 0.4
  const deep = height - bottom - top
  // Under the name of a step come the air, the step, and the arrow below it.
  if (deep < row + 24 + Math.min(deep * 0.3, 34) + 26) return undefined
  const each = (width - 2 * EDGE - GAP) / 2
  const step = (i: number, name: string, up: boolean, limit: number): AirStep => {
    const [a, b] = [EDGE + i * (each + GAP), EDGE + i * (each + GAP) + each]
    const words = `${formatMm(limit)} at most`
    const size = textWidth(words, text)
    // Both are drawn to one scale, so that the smaller one looks smaller.
    const high = Math.min(deep * 0.3, 34) * (limit / Math.max(into, down))
    const [y, foot] = [top + row + 24 + Math.min(deep * 0.3, 34), top + deep]
    const [before, after] = up ? [y, y - high] : [y - high, y]
    // The words stand past the end of the skin, beside the line that measures the step.
    const ends = b - size - 26
    const edge = Math.min(a + each * 0.44, ends - 20)
    const base = Math.min(foot, y + 26)
    const over = Math.min(before, after) - 13
    boxes[name] = { x: a, y: top, width: textWidth(name, text), height: text + 4 }
    boxes[`${name} size`] = { x: b - size, y: (before + after) / 2 - text * 0.6, width: size, height: text + 4 }
    return {
      name: { text: name, at: [a, top + text] },
      skin: [[a, before], [edge, before], [edge, after], [ends, after], [ends, base], [a, base]],
      air: [[[a, over], [edge - 10, over], [edge + 6, over + (up ? -3 : Math.min(9, high * 0.5))], [ends, over + (up ? -3 : Math.min(9, high * 0.5))]]],
      size: { at: ends + 10, from: before, to: after, text: words, x: b - size },
      extensions: [[[edge, before], [ends + 15, before]], [[ends, after], [ends + 15, after]]],
    }
  }
  const words = Math.max(...notes.map((n) => textWidth(n, text)))
  const note = { x: EDGE, y: height - EDGE - (notes.length - 1) * row, lines: notes }
  boxes.notes = { x: note.x, y: note.y - text, width: words, height: (notes.length - 1) * row + text + 4 }
  const [front, rear] = [0, l]
  return {
    width, height, text, streams, called, notes: note, boxes, wing: [...upper, ...lower].map(seen),
    panel: [...along(front, rear), [rear, 0] as Vec2, [front, 0] as Vec2].map(seen),
    gaps: [[seen([rear + opening.gap / 2, skinAt(shape, rear)]), seen([rear + opening.gap / 2, 0])]],
    steps: [step(0, 'A step up', true, into), step(1, 'A step down', false, down)],
  }
}
