import type { Vec2 } from '../engine'
import { acrossBarrel, halfCircle, silhouetteOf } from '../parts/halves'
import type { Drill } from '../parts/machines'
import { drillParts } from '../parts/machines/drill'
import { formatLimits, formatMm } from './format'
import { textWidth, wrap } from './glyphs'
import { hatched, type SectionEnd, sectionEnds } from './half-layout'
import type { Box } from './layout'

export type DrillName = { lines: string[]; x: number; y: number; anchor: 'start' | 'end'; leader: readonly [Vec2, Vec2]; mine: boolean }
export type DrillLayout = {
  text: number
  scale: number
  /** The whole drill from its side: the housing, and everything else on it. */
  housing: Vec2[]
  others: Vec2[][]
  /** Cut across the motor: both halves, what is behind the cut, and the motor. */
  halves: [Vec2[], Vec2[]]
  behind: Box[]
  hatch: [Vec2, Vec2][][]
  motor: { at: Vec2; radius: number }
  section: SectionEnd[]
  centers: Vec2[][]
  names: DrillName[]
  notes: { x: number; y: number; lines: string[] }
  /** Around everything that is written, and around the views. */
  boxes: Record<string, Box>
}
const [EDGE, ROW, GAP] = [14, 1.38, 14]

/** The sheet of a drill: from its side, and cut across the motor, with what the motor needs from the two halves. */
export function layoutDrill({ body, motor, play }: Drill, width: number, height: number): DrillLayout {
  const text = Math.min(16, Math.max(12, Math.min(width / 34, height / 22)))
  const row = text * ROW
  const notes = [
    `The halves have to meet all around, with any motor. It may have ${formatMm(play)} of room between them at most, straight across.`,
    'Both halves are made to your drawing, one of them as its mirror image.',
  ].flatMap((n) => wrap(n, width - 2 * EDGE, text))
  const { nose, battery, trigger } = drillParts(body)
  const { half: { barrel, grip }, cradle, high } = body
  const [x0, x1] = [Math.min(barrel.from, battery.x[0]), nose.at(-1)?.x[1] ?? barrel.to]
  const [y0, y1] = [battery.y[0], cradle.at + barrel.wide / 2]

  const called = [['Motor', `⌀${formatLimits(motor)}`], ['Mirror image'], ['Your half']] as const
  const beside = Math.max(...called[0].map((l) => textWidth(l, text)))
  const between = 34
  const bottom = notes.length * row + EDGE + 8
  // The names of the two halves stand above them, where they have nothing to cross.
  const top = 20 + row
  const scale = Math.max(0.4, Math.min((height - top - bottom) / (y1 - y0), (width - 2 * EDGE - between - beside - GAP - 18) / (x1 - x0 + 2 * battery.half)))
  const spare = width - 2 * EDGE - between - beside - GAP - 18 - scale * (x1 - x0 + 2 * battery.half)
  const left = EDGE + spare / 2
  const floor = top + scale * (y1 - y0) + Math.max(0, height - top - bottom - scale * (y1 - y0)) * 0.4
  const seen = ([x, y]: Vec2): Vec2 => [left + (x - x0) * scale, floor - (y - y0) * scale]
  const middle = left + (x1 - x0) * scale + between + battery.half * scale
  /** Looking back from the nose, so the player's half, which is the left one of the drill, is on the right. */
  const across = (z: number, y: number): Vec2 => [middle + z * scale, floor - (y - y0) * scale]
  const box = (a: Vec2, b: Vec2): Vec2[] => [a, [b[0], a[1]], b, [a[0], b[1]]]

  const arc = halfCircle(() => cradle.radius)
  const cutHalf = (side: 1 | -1) => acrossBarrel(barrel.wide, high, arc).map(([s, z]) => across(-side * z, cradle.at + s))
  const halves: [Vec2[], Vec2[]] = [cutHalf(1), cutHalf(-1)]
  const under = cradle.at - barrel.wide / 2
  const at = trigger.outline.reduce((most, [x]) => Math.max(most, x), 0) + 26
  const foot = Math.min(...grip.map((p) => p[1]))
  const wide = (z: number, from: number, to: number): Box => { const [x, y] = across(-z, to); return { x, y, width: 2 * z * scale, height: (to - from) * scale } }
  const behind = [wide(high, foot, under), wide(battery.half, battery.y[0], foot)]
  const [high1, low1] = [seen([at, y1]), seen([at, under])]
  const axis = across(0, cradle.at)
  const radius = (motor.max / 2) * scale

  // ---- names ----
  const boxes: Record<string, Box> = {
    side: { x: left, y: floor - (y1 - y0) * scale, width: (x1 - x0) * scale, height: (y1 - y0) * scale },
    section: { x: middle - battery.half * scale, y: floor - (y1 - y0) * scale, width: 2 * battery.half * scale, height: (y1 - y0) * scale },
  }
  const right = middle + battery.half * scale + GAP
  const name = (lines: readonly string[], y: number, to: Vec2): DrillName => {
    boxes[lines[0] ?? ''] = { x: right, y: y - text, width: Math.max(...lines.map((l) => textWidth(l, text))), height: (lines.length - 1) * row + text + 4 }
    return { lines: [...lines], x: right, y, anchor: 'start', leader: [[right - 5, y - text * 0.35], to], mine: false }
  }
  /** Above its half, from the middle outward, so that the two names cannot meet. */
  const aboveHalf = (label: string, side: 1 | -1): DrillName => {
    const [x, y] = across(side * high * 0.55, y1)
    const [from, w] = [middle + side * 9, textWidth(label, text)]
    boxes[label] = { x: side > 0 ? from : from - w, y: y - 14 - text, width: w, height: text + 4 }
    return { lines: [label], x: from, y: y - 14, anchor: side > 0 ? 'start' : 'end', leader: [[x, y - 9], [x, y + 3 * scale]], mine: side > 0 }
  }
  const names = [name(called[0], axis[1] - row * 0.2, [axis[0] + radius * 0.55, axis[1] - radius * 0.3]), aboveHalf(called[1][0], -1), aboveHalf(called[2][0], 1)]
  const words = Math.max(...notes.map((l) => textWidth(l, text)))
  const note = { x: EDGE, y: height - EDGE - (notes.length - 1) * row, lines: notes }
  boxes.notes = { x: note.x, y: note.y - text, width: words, height: (notes.length - 1) * row + text + 4 }
  return {
    text, scale, names, notes: note, boxes, halves, behind,
    housing: silhouetteOf(body).map(seen),
    others: [
      box([battery.x[0], battery.y[0]], [battery.x[1], battery.y[1]]).map(seen), trigger.outline.map(seen),
      ...nose.map(({ x: [a, b], radius: [r, s] }) => ([[a, cradle.at - r], [b, cradle.at - s], [b, cradle.at + s], [a, cradle.at + r]] as Vec2[]).map(seen)),
    ],
    hatch: halves.map((h, i) => hatched(i ? h.map(([x, y]): Vec2 => [-x, y]) : h, 8).map(([a, b]): [Vec2, Vec2] => (i ? [[-a[0], a[1]], [-b[0], b[1]]] : [a, b]))),
    motor: { at: axis, radius },
    section: sectionEnds(high1[0], high1[1], low1[1]),
    centers: [[seen([barrel.from - 4, cradle.at]), seen([x1 + 4, cradle.at])], [[axis[0] - radius - 8, axis[1]], [axis[0] + radius + 8, axis[1]]], [across(0, y1 + 4), across(0, under - 4)]],
  }
}
