import { type Control, controlsOn, type CylinderPattern, type Part, type SizeLimits, type Vec2 } from '../engine'
import { layersOf, openingsOf, outlineOf } from '../parts/built'
import { type FrameShape, frameShape } from './cells'
import { formatAbout, formatLimits, formatMm } from './format'
import { textWidth } from './glyphs'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize, sizeBox, sizeRow } from './layout'
import { generalNote, type GeneralNote } from './note'
import { type Block, placeBlocks, type Tidy } from './place'

export type BuiltBasic = { name: string; from: Vec2; to: Vec2; at: number; text: string; upright: boolean }
export type BuiltHole = { id: string; at: Vec2; radius: number; size: { x: number; y: number; words: string }; onSize: PlacedFrame[]; onSurface: PlacedFrame[]; locked: boolean }

/** Everything on the sheet of a part made from pieces, in pixels. */
export type BuiltLayout = {
  /** The size it was laid out at. A sheet too small for all of it is laid out larger, and then drawn smaller. */
  width: number
  height: number
  text: number
  /** Pixels per mm, the same in both views. */
  scale: number
  front: Box
  side: Box
  /** The outline of each layer from above, and its edges from the side. */
  outlines: Vec2[][]
  steps: Box[]
  holes: BuiltHole[]
  /** Holes that only have to be there, so they have no callout. */
  open: { at: Vec2; radius: number }[]
  hidden: Vec2[][]
  centers: Vec2[][]
  /** Lines that carry a side on to its letter. */
  extensions: Vec2[][]
  basics: BuiltBasic[]
  sizes: PlacedSize[]
  datums: PlacedDatum[]
  /** Locked frames on faces and sides. */
  locked: PlacedFrame[]
  /** For every surface without a frame of its own. */
  note: GeneralNote
  leads: Record<string, Vec2[]>
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
/** What a frame of the player's usually needs, kept free so that nothing moves when one is added. */
const usual = (letters: string): Control => ({
  id: '', characteristic: 'position', target: { feature: '', attach: 'size' }, composite: false,
  segments: [{ value: 0.08, diameter: true, modifier: 'M', datums: [...letters].map((letter) => ({ letter })) }],
})

/** Sheets smaller than this, in pixels each way, are laid out larger and drawn smaller. No text gets smaller than about 11 pixels. */
const ZOOMS = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64]
/** The views may shrink this far to make room for the callouts, before the whole sheet does. */
const SHRINK = [1, 0.86, 0.72, 0.6]
const LEAST = 104
/** Pixels per mm at the most, so that a small part does not fill the sheet. */
const LARGEST = 3.4
/** A view lower than this has no room for a letter and a dimension on its end. */
const FLAT = 60
const CLEAN = [1, 0.88, 0.76, 0.66]

/** Places the views of a part made from pieces, and all its callouts, on a sheet of this size. */
export function layoutBuilt(part: Part, width: number, height: number, own?: string): BuiltLayout {
  let made: BuiltLayout | undefined
  // A leader across the other view reads as one of its lines, so a slightly smaller sheet is better than that.
  for (const zoom of CLEAN) for (const shrink of SHRINK) made ??= layoutAt(part, width / zoom, height / zoom, { own, shrink, least: LEAST, tidy: 'clean' })
  if (made) return made
  for (const zoom of ZOOMS) {
    const last = zoom === ZOOMS.at(-1)
    for (const tidy of last ? ['strict', 'loose'] as const : ['strict'] as const) for (const shrink of SHRINK) made ??= layoutAt(part, width / zoom, height / zoom, { own, shrink, least: last ? 60 : LEAST, tidy })
    if (made) break
  }
  // A drawing that is hard to read can still be made larger by hand. One that is not there cannot.
  for (let zoom = 0.61; !made && zoom > 0.05; zoom *= 0.95) for (const shrink of SHRINK) made ??= layoutAt(part, width / zoom, height / zoom, { own, shrink, least: 60, tidy: 'loose' })
  if (!made) throw new Error(`There is no room for the drawing of ${part.id} on a sheet of ${width} × ${height}`)
  return made
}

function layoutAt(part: Part, width: number, height: number, { own, shrink, least, tidy }: { own: string | undefined; shrink: number; least: number; tidy: Tidy }): BuiltLayout | undefined {
  const { thickness } = part
  const layers = layersOf(part)
  if (!layers || !thickness) throw new Error(`${part.id} is not made from pieces`)
  const text = 16
  const line = Math.round(text * 1.65)
  const outlines = layers.map(outlineOf)
  const [across, up] = [0, 1].map((k) => Math.max(...outlines.flat().map((p) => p[k as 0 | 1]))) as [number, number]
  const depth = middle(thickness)
  const bores = part.features.filter((f): f is CylinderPattern => f.kind === 'cylinders')
  const centers = bores.map((b) => b.centers[0] as Vec2)

  // ---- the views ----
  // Rows of dimensions stand below and to the left, the nearest first.
  const [rowsX, rowsY] = [0, 1].map((k) => [...new Set(centers.map((c) => c[k as 0 | 1]))].sort((a, b) => a - b)) as [number[], number[]]
  const [LEFT, BOTTOM] = [16 + 42 * rowsY.length, 10 + 31 * rowsX.length]
  /** The side across from the long one, where that is a datum too. A basic dimension beside the view says how far away it is. */
  const long = part.features.find((f) => f.kind === 'plane' && f.normal === 'y')?.id ?? ''
  const behind = part.features.find((f) => f.kind === 'plane' && f.behind === long)?.id
  const [BETWEEN, TOP, RIGHT] = [behind === undefined ? 44 : 64, 44, DATUM_SIZE + 6]
  const room = Math.min((height - BOTTOM - TOP) / up, (width - LEFT - BETWEEN - RIGHT) / (across + depth))
  const most = Math.min(room, LARGEST)
  const scale = most * shrink
  // A long and narrow part is never high, however large it is drawn. It may still make some room.
  if (up * scale < Math.min(least, up * most * (up < 0.3 * across ? 0.7 : 1))) return undefined
  const [w, h] = [across * scale, up * scale]
  const above = height - BOTTOM - TOP - h
  // Low on the sheet, so that there is room for callouts above it. A flat part leaves so much that it would look lost there.
  const floor = height - BOTTOM - above * (above > 2 * h ? 0.36 : 0.12)
  const front: Box = { x: LEFT + (width - LEFT - BETWEEN - RIGHT - w - depth * scale) * 0.12, y: floor - h, width: w, height: h }
  const side: Box = { x: front.x + w + BETWEEN + (width - RIGHT - front.x - w - BETWEEN - depth * scale) * 0.3, y: floor - h, width: depth * scale, height: h }
  const onFront = ([x, y]: Vec2): Vec2 => [front.x + x * scale, floor - y * scale]
  // The seating face is on the right, and the view looks at the part from its right side.
  const onSide = (z: number, y: number): Vec2 => [side.x + side.width - z * scale, floor - y * scale]
  const steps = layers.map(({ from, to }, i): Box => {
    const ys = (outlines[i] as Vec2[]).map((p) => p[1])
    const [x, top] = onSide(to, Math.max(...ys))
    return { x, y: top, width: (to - from) * scale, height: (Math.max(...ys) - Math.min(...ys)) * scale }
  })

  // ---- what is fixed to the views ----
  const basics: BuiltBasic[] = bores.flatMap((b, i): BuiltBasic[] => {
    const [x, y] = centers[i] as Vec2
    const [px, py] = onFront([x, y])
    const r = middle(b.size) / 2 * scale + 6
    // Bores in one row share a dimension, which goes to the nearest of them.
    const nearest = (row: 0 | 1, along: 0 | 1) => centers.every((c, k) => c[row] !== centers[i]?.[row] || c[along] > (centers[i]?.[along] ?? 0) || k === i)
    const both: BuiltBasic[] = [
      { name: `across ${b.id}`, from: [front.x, floor], to: [px, py + r], at: floor + 25 + 31 * rowsX.indexOf(x), text: formatMm(x), upright: false },
      { name: `up ${b.id}`, from: [px - r, py], to: [front.x, floor], at: front.x - 27 - 42 * rowsY.indexOf(y), text: formatMm(y), upright: true },
    ]
    return both.filter(({ upright }) => (upright ? nearest(1, 0) : nearest(0, 1)))
  })
  const letter = (feature: string) => part.datumFeatures.find((d) => d.feature === feature)?.letter
  const plane = (normal: 'x' | 'z') => part.features.find((f) => f.kind === 'plane' && f.normal === normal)?.id ?? ''
  const [face, end] = [plane('z'), plane('x')]
  if (behind !== undefined) basics.push({ name: 'across to behind', from: [front.x + w, front.y], to: [front.x + w, floor], at: front.x + w + 24, text: formatMm(up), upright: true })
  // Past the last dimension, where the side is still straight.
  const [pastX, pastY] = [(rowsX.at(-1) ?? 0) * scale, (rowsY.at(-1) ?? 0) * scale]
  // On a flat part there is no room on the end itself, beside its dimension. Its letter goes on a line that carries it on.
  const carried = h < FLAT
  const datums = [
    { letter: letter(long), at: [front.x + Math.min(w - 16, Math.max(pastX + 20, w * 0.84)), floor] as Vec2, toward: 'down' as const },
    { letter: letter(end), at: [front.x, carried ? front.y - 19 : floor - Math.min(h - 13, pastY + 17)] as Vec2, toward: 'left' as const },
    { letter: letter(face), at: [side.x + side.width, floor - h * 0.5] as Vec2, toward: 'right' as const },
    { letter: behind && letter(behind), at: [front.x + Math.min(w - 16, w * 0.84), front.y] as Vec2, toward: 'up' as const },
  ].flatMap((d): PlacedDatum[] => (d.letter ? [{ ...d, letter: d.letter }] : []))
  const sizes = sizeRow(front.y, text, [{ name: 'thickness', from: side.x, to: side.x + side.width, limits: thickness }], front.x + w + 6, width - 4)
  const basicBox = ({ from, to, at, text: words, upright }: BuiltBasic): Box => {
    const wide = words.length * text * 0.66 + 12
    const [x, y] = upright ? [at, (from[1] + to[1]) / 2] : [(from[0] + to[0]) / 2, at]
    return { x: x - wide / 2, y: y - 13, width: wide, height: 26 }
  }

  // ---- the callouts, which find their own places ----
  const shape = (control: Control) => frameShape(control, text)
  const holes = bores.map((bore, i) => {
    const center = onFront(centers[i] as Vec2)
    const frames = controlsOn(part, bore.id).map((control) => ({ control, shape: shape(control) }))
    const [onSize, onSurface] = (['size', 'surface'] as const).map((attach) => frames.filter((f) => f.control.target.attach === attach)) as [typeof frames, typeof frames]
    const words = `⌀${formatLimits(bore.size)}`
    const mine = bore.id === own
    const widest = Math.max(textWidth(words, text + 1), ...onSize.map((f) => f.shape.width), mine ? shape(usual('ABC')).width : 0)
    const rows = mine ? Math.max(2, onSize.length) : onSize.length
    const datum = letter(bore.id)
    return { bore, center, words, onSize, onSurface, mine, datum, // In steps, so that the rest stays where it is while a value is changed.
      block: { width: mine ? Math.ceil(widest / 24) * 24 : widest, height: text + 8 + rows * line + (datum ? DATUM_SIZE : 0) } }
  })
  const frameOf = (feature: string) => part.controls.find((c) => c.target.feature === feature)
  const flat = (feature: string, target: Block['target']): { control: Control; shape: FrameShape; target: Block['target'] }[] => {
    const control = frameOf(feature)
    return control ? [{ control, shape: shape(control), target }] : []
  }
  const straight = (from: Vec2, to: Vec2, out: Vec2) => ({ from, to, out })
  const faces = [
    ...flat(long, straight([front.x + w * 0.1, floor], [front.x + w * 0.72, floor], [0, 1])),
    ...flat(end, straight([front.x, floor - h * 0.95], [front.x, floor - h * 0.3], [-1, 0])),
    ...(behind === undefined ? [] : flat(behind, straight([front.x + w * 0.1, front.y], [front.x + w * 0.72, front.y], [0, -1]))),
    ...flat(face, straight([side.x + side.width, floor - h * 0.92], [side.x + side.width, floor - h * 0.08], [1, 0])),
  ]
  const general = part.controls.find((c) => part.features.some((f) => f.kind === 'edge' && f.id === c.target.feature))
  const remark = generalNote(general, text)
  const blocks: Block[] = [
    ...holes.map(({ bore, center, words, block }) => ({ name: bore.id, ...block, row: text * 0.62, words: textWidth(words, text + 1) + 4, target: { center, radius: middle(bore.size) / 2 * scale } })),
    ...holes.flatMap(({ onSurface, center, bore }) => (onSurface[0] ? [{ name: onSurface[0].control.id, hole: bore.id, width: Math.max(...onSurface.map((f) => f.shape.width)), height: onSurface.length * line, row: line / 2, target: { center, radius: middle(bore.size) / 2 * scale } }] : [])),
    ...faces.map(({ control, shape: s, target }) => ({ name: control.id, width: s.width, height: s.height, row: line / 2, ...(target && { target }) })),
    { name: 'note', width: remark.width, height: remark.height, row: 0, near: [width, height] },
  ]
  const fixed: Record<string, Box> = Object.fromEntries([
    ...basics.map((b) => [b.name, basicBox(b)] as const), ...sizes.map((z) => [z.name, sizeBox(z, text)] as const), ...datums.map((d) => [`datum ${d.letter}`, datumBox(d)] as const),
  ])
  // Extension lines run between the views and the dimensions, so callouts stay out of that whole area.
  const lines: Box[] = [
    { x: front.x, y: floor, width: Math.max(...rowsX) * scale + 6, height: BOTTOM - 6 },
    { x: front.x - LEFT + 6, y: floor - pastY - 6, width: LEFT - 6, height: pastY + 6 },
    ...sizes.map(({ from, to, at }) => ({ x: from, y: at - 8, width: to - from, height: side.y - at + 8 })),
  ]
  const placed = placeBlocks(blocks, {
    width, height, views: [front, side], lines, words: Object.values(fixed),
    holes: holes.map(({ bore, center }) => ({ of: bore.id, center, radius: middle(bore.size) / 2 * scale + 3 })),
  }, tidy)
  if (!placed) return undefined
  const spot = (name: string): Vec2 => placed.at[name] ?? [0, 0]

  // ---- in their places ----
  const boxes: Record<string, Box> = { front, side, ...fixed }
  const put = (frames: readonly { control: Control; shape: FrameShape }[], x: number, y: number): PlacedFrame[] => frames.map((f, i) => {
    boxes[f.control.id] = { x, y: y + i * line, width: f.shape.width, height: f.shape.height - 1 }
    return { ...f, x, y: y + i * line }
  })
  const drawn = holes.map(({ bore, center, words, onSize, onSurface, mine, datum }): BuiltHole => {
    const [x, y] = spot(bore.id)
    boxes[mine ? 'callout' : `size ${bore.id}`] = { x, y, width: textWidth(words, text + 1), height: text + 6 }
    const under = put(onSize, x, y + text + 8)
    if (datum) {
      const d: PlacedDatum = { letter: datum, at: [x + 24, y + text + 7 + onSize.length * line], toward: 'down' }
      datums.push(d)
      boxes[`datum ${datum}`] = datumBox(d)
    }
    const first = onSurface[0]
    return {
      id: bore.id, at: center, radius: middle(bore.size) / 2 * scale, size: { x, y: y + text, words }, locked: !mine,
      onSize: under, onSurface: first ? put(onSurface, ...spot(first.control.id)) : [],
    }
  })
  const locked = faces.flatMap((f) => put([f], ...spot(f.control.id)))
  const { note, box: noteBox } = remark.at(...spot('note'))
  // Its frame can be ringed by itself, so the words above it have a box of their own.
  boxes.note = { ...noteBox, height: note.size + 6 }
  if (note.frame) put([note.frame], note.frame.x, note.frame.y)
  const cross = ([x, y]: Vec2, r: number): Vec2[][] => [[[x - r, y], [x + r, y]], [[x, y - r], [x, y + r]]]
  const [near, far] = [side.x, side.x + side.width]
  return {
    width, height, text, scale, front, side, outlines: outlines.map((o) => o.map(onFront)), steps, holes: drawn, open: openingsOf(part).map(({ at, radius }) => ({ at: onFront(at), radius: radius * scale })), basics, sizes, datums, locked, boxes, leads: placed.leads,
    note,
    extensions: carried && letter(end) ? [[[front.x, front.y - 3], [front.x, front.y - 30]]] : [],
    hidden: drawn.flatMap(({ at: [, y], radius }) => [-radius, radius].map((by): Vec2[] => [[near, y + by], [far, y + by]])),
    centers: drawn.flatMap(({ at, radius }): Vec2[][] => [...cross(at, radius + 8), [[near - 8, at[1]], [far + 8, at[1]]]]),
  }
}

/** The thickness as its dimension reads, for the title of the drawing. */
export const thicknessWords = (part: Part): string => (part.thickness ? formatAbout(part.thickness) : '')
