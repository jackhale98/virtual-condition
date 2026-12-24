import { type Control, controlsOn, type CylinderPattern, type Part, type Vec2 } from '../engine'
import { acrossBarrel, halfCircle, halfOf, silhouetteOf } from '../parts/halves'
import { type FrameShape, frameShape } from './cells'
import { formatAbout, formatLimits, formatMm } from './format'
import { textWidth } from './glyphs'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'
import { generalNote, type GeneralNote, generalProfile } from './note'
import { type Block, placeBlocks, type Tidy } from './place'

export type SectionEnd = { end: [Vec2, Vec2]; arrow: [Vec2, Vec2] }
/** The two ends of a line that cuts a view across at this place, looked at toward the left. */
export const sectionEnds = (x: number, top: number, floor: number): SectionEnd[] =>
  [{ from: top - 16, to: top - 2 }, { from: floor + 16, to: floor + 2 }].map(({ from, to }) => ({ end: [[x, from], [x, to]], arrow: [[x, from], [x - 20, from]] }))

export type HalfHole = { id: string; at: Vec2; radius: number; size: { x: number; y: number; words: string }; frames: PlacedFrame[] }
/** Everything on the sheet of one half of a housing, in pixels. */
export type HalfLayout = {
  /** The size it was laid out at. A sheet too small for all of it is laid out larger, and then drawn smaller. */
  width: number
  height: number
  text: number
  scale: number
  front: Box
  side: Box
  outline: Vec2[]
  /** The groove, seen from its open side. */
  groove: Box
  /** What the section cuts through, and what lies behind that. */
  cut: Vec2[][]
  behind: Box[]
  hatch: [Vec2, Vec2][]
  /** The groove in the section, from one rim to the other. */
  arc: Vec2[]
  /** Where the section is taken: only the two ends of the line across the first view, each with an arrow that points the way it is looked at. */
  section: SectionEnd[]
  holes: HalfHole[]
  centers: Vec2[][]
  basics: { name: string; from: Vec2; to: Vec2; at: number; text: string; upright: boolean }[]
  /** The true radius of the groove, and the player's frames under it. */
  radius: { box: Box; text: string }
  frames: PlacedFrame[]
  lead: Vec2[]
  sizes: PlacedSize[]
  datums: PlacedDatum[]
  /** The frame on the open face. */
  flat: PlacedFrame | undefined
  note: GeneralNote
  leads: Record<string, Vec2[]>
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

/** What the player's frame usually needs, kept free so that nothing moves when it is changed. */
const USUAL: Control = { id: '', characteristic: 'profile-of-a-surface', target: { feature: '', attach: 'surface' }, composite: false, segments: [{ value: 0.25, unequal: 0.05, diameter: false, datums: ['A', 'B', 'C'].map((letter) => ({ letter })) }] }
/** Sheets smaller than this, in pixels each way, are laid out larger and drawn smaller. */
const ZOOMS = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58, 0.52]
const SHRINK = [1, 0.88, 0.76, 0.66]

/** Places the views of one half of a housing, and all its callouts, on a sheet of this size. */
export function layoutHalf(part: Part, width: number, height: number): HalfLayout {
  let made: HalfLayout | undefined
  for (const tidy of ['clean', 'strict'] as const) for (const zoom of ZOOMS) for (const shrink of SHRINK) made ??= layoutAt(part, width / zoom, height / zoom, shrink, tidy)
  for (let zoom = 0.48; !made && zoom > 0.05; zoom *= 0.9) for (const shrink of SHRINK) made ??= layoutAt(part, width / zoom, height / zoom, shrink, 'loose')
  if (!made) throw new Error(`There is no room for the drawing of ${part.id} on a sheet of ${width} × ${height}`)
  return made
}

function layoutAt(part: Part, width: number, height: number, shrink: number, tidy: Tidy): HalfLayout | undefined {
  const body = halfOf(part)
  if (!body || !part.thickness) throw new Error(`${part.id} is not half of a housing`)
  const { half: { barrel, grip }, cradle, high, holes: [first, second], general } = body
  if (!first || !second) throw new Error(`${part.id} has no two holes to hold it`)
  const text = 16
  const line = Math.round(text * 1.65)
  const outline = silhouetteOf(body)
  const [left, low] = [0, 1].map((k) => Math.min(...outline.map((p) => p[k as 0 | 1]))) as [number, number]
  const [right, top] = [0, 1].map((k) => Math.max(...outline.map((p) => p[k as 0 | 1]))) as [number, number]
  const shape = (control: Control) => frameShape(control, text)
  const own = controlsOn(part, cradle.id).map((control) => ({ control, shape: shape(control) }))

  // ---- the views ----
  const [LEFT, BOTTOM, RIGHT] = [14, 72, 14]
  const lowest = Math.max(...grip.map(([x]) => x))
  const callouts = [first, second].map((hole: CylinderPattern) => {
    const words = `⌀${formatLimits(hole.size)}`
    const list = controlsOn(part, hole.id).map((control) => ({ control, shape: shape(control) }))
    return { hole, words, list, width: Math.max(textWidth(words, text + 1), ...list.map((f) => f.shape.width)), height: text + 8 + list.length * line + DATUM_SIZE }
  })
  // The player's callout stands above them.
  const TOP = 26 + Math.max(1, own.length) * line + 26
  const scaleWith = (between: number) => Math.min((height - BOTTOM - TOP) / (top - low), (width - LEFT - between - RIGHT) / (right - left + high), 3) * shrink
  // Between them there is a dimension, and beside the foot the callout of the first hole.
  const BETWEEN = [1, 2, 3].reduce((between) => Math.max(88, (callouts[0]?.width ?? 0) + 28 - (right - lowest) * scaleWith(between)), 88)
  const scale = scaleWith(BETWEEN)
  if (scale * (top - low) < 120) return undefined
  const [w, h, deep] = [(right - left) * scale, (top - low) * scale, high * scale]
  const spare = width - LEFT - RIGHT - BETWEEN - w - deep
  const [x0, floor] = [LEFT + spare * 0.14, height - BOTTOM - (height - BOTTOM - TOP - h) * 0.25]
  const front: Box = { x: x0, y: floor - h, width: w, height: h }
  const side: Box = { x: x0 + w + BETWEEN, y: floor - h, width: deep, height: h }
  const onFront = ([x, y]: Vec2): Vec2 => [front.x + (x - left) * scale, floor - (y - low) * scale]
  // Its open face is the side nearer to the first view, which looks straight at that face.
  const onSide = (depth: number, y: number): Vec2 => [side.x + depth * scale, floor - (y - low) * scale]
  const [under, over] = [cradle.at - barrel.wide / 2, cradle.at + barrel.wide / 2]
  const arc = halfCircle(() => cradle.radius).map(([s, z]) => onSide(-z, cradle.at + s))
  // Through the groove and through the foot, but past the holes and the grip.
  const gripTop = grip.at(-1)?.[0] ?? 0
  const at = Math.max(gripTop + 4, first.centers[0]?.[0] ?? 0) * 0.5 + lowest * 0.5
  const across = crossings(outline, at)
  const cut = across.map(([y0, y1]): Vec2[] => (y1 > cradle.at && y0 < cradle.at
    ? acrossBarrel(barrel.wide, high, halfCircle(() => cradle.radius)).map(([s, z]) => onSide(-z, cradle.at + s))
    : [onSide(0, y0), onSide(high, y0), onSide(high, y1), onSide(0, y1)]))
  const behind = across.slice(1).map(([y0], i): Box => { const from = across[i]?.[1] ?? y0; const [x, y] = onSide(0, y0); return { x, y, width: deep, height: (y0 - from) * scale } })
  const [cutTop, cutLow] = [onFront([at, over]), onFront([at, low])]
  const section = sectionEnds(cutTop[0], cutTop[1], cutLow[1])

  // ---- what is fixed to the views ----
  const axis = onFront([0, cradle.at])[1]
  const [b, c] = [onFront(first.centers[0] as Vec2), onFront(second.centers[0] as Vec2)]
  const r = Math.max(4, ((first.size.min + first.size.max) / 4) * scale)
  const [bx, by] = first.centers[0] as Vec2
  const [cx, cy] = second.centers[0] as Vec2
  const past = front.x + w
  const basics = [
    { name: 'between the holes', from: [c[0], c[1] + r + 5] as Vec2, to: [b[0], b[1] + r + 5] as Vec2, at: floor + 30, text: formatMm(Math.abs(bx - cx)), upright: false },
    { name: 'up to the groove', from: [past + 4, axis] as Vec2, to: [b[0] + r + 5, b[1]] as Vec2, at: past + 29, text: formatMm(cradle.at - by), upright: true },
    // The usual place for the second hole is level with the groove, where one dimension says both.
    ...(Math.abs(cy - cradle.at) > 1e-9 ? [{ name: 'up to the second hole', from: [c[0] - r - 5, c[1]] as Vec2, to: [b[0] - r - 5, b[1]] as Vec2, at: front.x - 24, text: formatMm(cy - by), upright: true }] : []),
  ]
  const basicBox = ({ from, to, at: where, text: words, upright }: (typeof basics)[number]): Box => {
    const wide = words.length * text * 0.66 + 12
    const [x, y] = upright ? [where, (from[1] + to[1]) / 2] : [(from[0] + to[0]) / 2, where]
    return { x: x - wide / 2, y: y - 13, width: wide, height: 26 }
  }
  const thick = formatAbout(part.thickness)
  const sizes: PlacedSize[] = [{ name: 'thickness', from: side.x, to: side.x + deep, at: floor + 18, text: thick, x: Math.min(width - 6 - textWidth(thick, text) / 2, side.x + deep / 2) }]
  const sizeBoxes = sizes.map((s): [string, Box] => [s.name, { x: s.x - textWidth(s.text, text) / 2, y: s.at + 4, width: textWidth(s.text, text), height: 20 }])
  const letterOf = (feature: string) => part.datumFeatures.find((d) => d.feature === feature)?.letter
  const face = part.features.find((f) => f.kind === 'plane')?.id ?? ''
  const datums: PlacedDatum[] = [{ letter: letterOf(face) ?? 'A', at: onSide(0, low + (under - low) * 0.36), toward: 'left' }]

  // ---- the player's callout ----
  const radiusText = `R${formatMm(cradle.radius)}`
  const radiusWidth = textWidth(radiusText, text) + 14
  const wide = Math.ceil(Math.max(shape(USUAL).width, ...own.map((f) => f.shape.width)) / 24) * 24
  const callout: Box = { x: Math.max(6, Math.min(width - wide - 8, side.x - 58)), y: front.y - 26 - Math.max(1, own.length) * line - 20, width: wide, height: 26 + Math.max(1, own.length) * line }
  if (callout.y < 4) return undefined
  const frames = own.map((f, i): PlacedFrame => ({ ...f, x: callout.x, y: callout.y + 26 + i * line }))
  const from: Vec2 = [callout.x + 16, callout.y + 26 + own.length * line]
  // In through the open side, onto the deepest third of the groove.
  const tip = arc[Math.round((arc.length - 1) * 0.42)] as Vec2
  const lead: Vec2[] = [from, [from[0], front.y - 8], tip]

  // ---- the callouts that find their own places ----
  const holes = callouts.map((callout, i) => ({ ...callout, center: i ? c : b }))
  // The first hole's callout goes under the dimension beside the foot, so that its leader stays out of the section.
  const [holding] = holes
  const beside: Box | undefined = holding && { x: onFront([lowest, 0])[0] + 16, y: b[1] + 8, width: holding.width, height: holding.height }
  const foot = beside && beside.x + beside.width < side.x - 10 && beside.y + beside.height < height - 4 ? beside : undefined
  if (!foot && tidy !== 'loose') return undefined
  const flat = controlsOn(part, face).map((control) => ({ control, shape: shape(control) }))[0]
  const remark = generalNote(generalProfile(general, 'A', 'B', 'C'), text, 'narrow')
  const blocks: Block[] = [
    ...holes.slice(foot ? 1 : 0).map(({ hole, center, words, width: across, height: tall }): Block => ({ name: hole.id, width: across, height: tall, row: text * 0.62, words: textWidth(words, text + 1) + 4, target: { center, radius: r } })),
    ...(flat ? [{ name: flat.control.id, width: flat.shape.width, height: flat.shape.height, row: line / 2, target: { from: onSide(0, low + 2), to: onSide(0, low + (under - low) * 0.24), out: [-1, 0] as Vec2 } }] : []),
    { name: 'note', width: remark.width, height: remark.height, row: 0, near: [width, height * 0.6] },
  ]
  const parts = [[under, over, left, right], ...bands(grip, under)].map(([y0 = 0, y1 = 0, a = 0, z = 0]): Box => { const [x, y] = onFront([a, y1]); return { x, y, width: (z - a) * scale, height: (y1 - y0) * scale } })
  const fixed: Record<string, Box> = Object.fromEntries([...basics.map((d) => [d.name, basicBox(d)] as const), ...sizeBoxes, ...datums.map((d) => [`datum ${d.letter}`, datumBox(d)] as const)])
  // No leader comes up to the open face from below, where it would run along the thickness.
  const corner: Box = { x: side.x - 14, y: floor - 3, width: 14, height: 30 }
  const placed = placeBlocks(blocks, {
    width, height, views: [...parts, side], words: [...Object.values(fixed), callout, corner, ...(foot ? [foot] : [])],
    lines: [...section.map(({ end: [[x, a], [, z]] }): Box => ({ x: x - 24, y: Math.min(a, z) - 6, width: 28, height: 22 })), { x: side.x - 2, y: floor, width: deep + 4, height: 24 }, { x: c[0] - 4, y: floor, width: b[0] - c[0] + 8, height: 34 }, { x: past, y: axis, width: 33, height: b[1] - axis }],
    holes: holes.map(({ hole, center }) => ({ of: hole.id, center, radius: r + 3 })), paths: [lead],
  }, tidy)
  if (!placed) return undefined
  const spot = (name: string): Vec2 => (foot && name === first.id ? [foot.x, foot.y] : placed.at[name] ?? [0, 0])
  const leads = { ...placed.leads }
  if (foot) {
    const start: Vec2 = [foot.x - 3, foot.y + text * 0.62]
    const long = Math.hypot(start[0] - b[0], start[1] - b[1]) || 1
    leads[first.id] = [start, [b[0] + ((start[0] - b[0]) * r) / long, b[1] + ((start[1] - b[1]) * r) / long]]
  }

  // ---- in their places ----
  const boxes: Record<string, Box> = { front, side, ...fixed, callout: { ...callout, width: Math.max(radiusWidth, ...own.map((f) => f.shape.width)) } }
  for (const f of frames) boxes[f.control.id] = { x: f.x, y: f.y, width: f.shape.width, height: f.shape.height - 1 }
  const put = (f: { control: Control; shape: FrameShape }, [x, y]: Vec2): PlacedFrame => {
    boxes[f.control.id] = { x, y, width: f.shape.width, height: f.shape.height - 1 }
    return { ...f, x, y }
  }
  const drawn = holes.map(({ hole, center, words, list }): HalfHole => {
    const [x, y] = spot(hole.id)
    boxes[`size ${hole.id}`] = { x, y, width: textWidth(words, text + 1), height: text + 6 }
    const letter = letterOf(hole.id)
    if (letter) {
      const d: PlacedDatum = { letter, at: [x + 24, y + text + 7 + list.length * line], toward: 'down' }
      datums.push(d)
      boxes[`datum ${letter}`] = datumBox(d)
    }
    return { id: hole.id, at: center, radius: r, size: { x, y: y + text, words }, frames: list.map((f, i) => put(f, [x, y + text + 8 + i * line])) }
  })
  const { note, box: noteBox } = remark.at(...spot('note'))
  boxes.note = { ...noteBox, height: note.lines[0]?.rows.length === 2 ? 2 * note.row + 4 : note.size + 6 }
  if (note.frame) put(note.frame, [note.frame.x, note.frame.y])
  const cross = ([x, y]: Vec2, by: number): Vec2[][] => [[[x - by, y], [x + by, y]], [[x, y - by], [x, y + by]]]
  const rim = onFront([cradle.from, cradle.at + cradle.radius])
  return {
    width, height, text, scale, front, side, outline: outline.map(onFront), cut, behind, hatch: cut.flatMap((shapeOf) => hatched(shapeOf, 9)), arc, section, basics, sizes, datums, holes: drawn, frames, lead, note, leads, boxes,
    groove: { x: rim[0], y: rim[1], width: (cradle.to - cradle.from) * scale, height: 2 * cradle.radius * scale },
    radius: { box: { x: callout.x, y: callout.y, width: radiusWidth, height: 26 }, text: radiusText },
    flat: flat && put(flat, spot(flat.control.id)),
    centers: [...drawn.flatMap((d) => cross(d.at, d.radius + 7)), [onFront([cradle.from - 4, cradle.at]), [past + 14, axis]], [[side.x - 12, axis], [side.x + deep + 10, axis]]],
  }
}

/** From where to where a line across the part, at this place along it, is inside it. */
function crossings(outline: readonly Vec2[], x: number): Vec2[] {
  const ys = outline.flatMap((a, i) => { const p = outline[(i + 1) % outline.length] as Vec2; return (a[0] <= x) === (p[0] <= x) ? [] : [a[1] + ((p[1] - a[1]) * (x - a[0])) / (p[0] - a[0])] }).sort((a, b) => a - b)
  return ys.flatMap((y, i): Vec2[] => (i % 2 ? [] : [[y, ys[i + 1] ?? y]]))
}

/** The grip as a few level strips, each as wide as the grip is there, so that callouts can stand beside its narrow part. */
function bands(grip: readonly (readonly [number, number, number])[], to: number): [number, number, number, number][] {
  const heights = [...new Set(grip.map((p) => p[1]))].sort((a, b) => a - b)
  return heights.slice(1).map((y1, i) => {
    const y0 = heights[i] as number
    const on = grip.flatMap(([ax, ay], n) => { const p = grip[n + 1]; return p && Math.min(ay, p[1]) <= y0 + 1e-9 && Math.max(ay, p[1]) >= Math.min(to, y1) - 1e-9 ? [ax, p[0]] : [] })
    return [y0, y1, Math.min(...on), Math.max(...on)]
  })
}

/** Slanted lines across a shape that can have dents. */
export function hatched(shape: readonly Vec2[], gap: number): [Vec2, Vec2][] {
  // Turned so that the lines run level, which makes where they enter and leave easy to find.
  const s = Math.SQRT1_2
  const turned = shape.map(([x, y]): Vec2 => [(x - y) * s, (x + y) * s])
  const back = ([u, v]: Vec2): Vec2 => [(u + v) * s, (v - u) * s]
  const vs = turned.map((p) => p[1])
  const lines: [Vec2, Vec2][] = []
  for (let v = Math.ceil(Math.min(...vs) / gap) * gap + 0.01; v < Math.max(...vs); v += gap) {
    const us = turned.flatMap((a, i) => { const b = turned[(i + 1) % turned.length] as Vec2; return (a[1] <= v) === (b[1] <= v) ? [] : [a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1])] }).sort((a, b) => a - b)
    us.forEach((u, i) => { const end = us[i + 1]; if (i % 2 === 0 && end !== undefined && end - u > 1) lines.push([back([u, v]), back([end, v])]) })
  }
  return lines
}
