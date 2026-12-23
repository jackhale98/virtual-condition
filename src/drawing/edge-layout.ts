import { type Control, controlsOn, type Edge, type Part, type Vec2 } from '../engine'
import { type FrameShape, frameShape } from './cells'
import { formatMm } from './format'
import { textWidth } from './glyphs'
import { type Box, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize, sizeBox, sizeRow } from './layout'

export type EdgeLayout = {
  text: number
  /** Pixels per mm, the same in both views. */
  scale: number
  edge: Edge
  front: Box
  side: Box
  /** The whole outline, and the part of it that the player's frame controls. In pixels. */
  outline: Vec2[]
  own: Vec2[]
  /** The rounded corner: its center, its radius in mm, and where its dimension points. */
  round: { at: Vec2; radius: number; tip: Vec2; box: Vec2 }
  /** Frames on the edge, and how their leader runs. */
  frames: PlacedFrame[]
  lead: { from: Vec2; to: Vec2 }
  /** "D to E" under the frames. */
  note: Vec2
  flatness: PlacedFrame | undefined
  /** The frames on the two sides that meet the stops. */
  long: PlacedFrame | undefined
  end: PlacedFrame | undefined
  datums: PlacedDatum[]
  /** Where the two overall dimensions run. */
  dimensions: { below: number; beside: number }
  /** How thick the plate is. */
  sizes: PlacedSize[]
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const [LEFT, RIGHT, BOTTOM, BESIDE] = [54, 48, 84, 54]

/** Center and radius of the circle through three points. */
function circleThrough([ax, ay]: Vec2, [bx, by]: Vec2, [cx, cy]: Vec2): { at: Vec2; radius: number } {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by))
  const [a, b, c] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy]
  const at: Vec2 = [(a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d, (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d]
  return { at, radius: Math.hypot(ax - at[0], ay - at[1]) }
}

/** Places the two views of a plate with a rounded corner, and all its callouts, on a sheet of this size in pixels. */
export function layoutEdge(part: Part, width: number, height: number): EdgeLayout {
  const edge = part.features.find((f): f is Edge => f.kind === 'edge')
  const { stations } = edge ?? { stations: [] }
  const [first, second, middle, before, last] = [stations[0], stations[1], stations[Math.floor(stations.length / 2)], stations.at(-2), stations.at(-1)]
  if (!edge || !first || !second || !middle || !before || !last || stations.length < 5) throw new Error(`${part.id} needs a rounded corner to be drawn`)
  const [across, up] = [first[0], last[1]]
  const { thickness } = part
  const thick = thickness ? (thickness.min + thickness.max) / 2 : 14

  const text = width < 400 ? 15 : 16
  const shape = (control: Control) => frameShape(control, text)
  const line = Math.round(text * 1.65)
  // Room for two frames and the note under them, then for the frame on the end stop's side.
  const least = 8 + 2 * line + 24 + line + 14
  const scale = Math.max(60 / Math.max(across, up), Math.min((height - least - BOTTOM) / up, (width - LEFT - BESIDE - RIGHT) / (across + thick)))
  const [w, h] = [across * scale, up * scale]
  const [spareX, spareY] = [Math.max(0, width - LEFT - BESIDE - RIGHT - w - thick * scale), Math.max(0, height - least - BOTTOM - h)]
  const top = least + spareY * 0.5
  const between = BESIDE + Math.min(70, spareX * 0.45)
  const front: Box = { x: LEFT + (spareX - (between - BESIDE)) / 2, y: top, width: w, height: h }
  const side: Box = { x: front.x + w + between, y: top, width: thick * scale, height: h }
  const place = ([x, y]: Vec2): Vec2 => [front.x + x * scale, front.y + h - y * scale]

  const { at: center, radius } = circleThrough(second, middle, before)
  const onArc = (degrees: number): Vec2 => {
    const a = (degrees * Math.PI) / 180
    return place([center[0] + radius * Math.cos(a), center[1] + radius * Math.sin(a)])
  }

  const own = controlsOn(part, edge.id).map((control) => ({ control, shape: shape(control) }))
  const widest = Math.max(textWidth('D – E', text) + 60, ...own.map((f) => f.shape.width))
  const tip = onArc(52)
  const x = Math.max(8, Math.min(width - widest - 8, tip[0] - 60))
  const y = top - least + 8
  const frames = own.map((f, i) => ({ ...f, x, y: y + i * line }))
  const under = y + Math.max(1, frames.length) * line
  const note: Vec2 = [x + 2, under + text + 3]

  const locked = (id: string | undefined, name: string, at: (s: FrameShape) => Vec2): PlacedFrame | undefined => {
    const control = part.controls.find((c) => c.target.feature === id && c.characteristic === name)
    if (!control) return undefined
    const s = shape(control)
    const [fx, fy] = at(s)
    return { control, shape: s, x: fx, y: fy }
  }
  const plane = (normal: 'x' | 'y' | 'z') => part.features.find((f) => f.kind === 'plane' && f.normal === normal)?.id
  const letter = (id: string | undefined) => part.datumFeatures.find((d) => d.feature === id)?.letter
  const [end, long, face] = [plane('x'), plane('y'), plane('z')]
  const floor = top + h
  const symbolAt = front.x + Math.max(20, w * 0.13)
  const longFrame = locked(long, 'perpendicularity', () => [symbolAt + 25, floor + 17])
  const endFrame = locked(end, 'perpendicularity', () => [6, top - 14 - line])
  const flatness = locked(face, 'flatness', (s) => [Math.min(width - s.width - 6, side.x + side.width / 2 - s.width / 2), floor + 17])

  const datums = [
    { letter: letter(long), at: [symbolAt, floor] as Vec2, toward: 'down' as const },
    { letter: letter(end), at: [front.x, top + h * 0.64] as Vec2, toward: 'left' as const },
    { letter: letter(face), at: [side.x + side.width, top + h / 2] as Vec2, toward: 'right' as const },
  ].flatMap((d): PlacedDatum[] => (d.letter ? [{ ...d, letter: d.letter }] : []))

  const dimensions = { below: floor + 65, beside: front.x + w + between * 0.52 }
  const sizes = sizeRow(top, text, thickness ? [{ name: 'thickness', from: side.x, to: side.x + side.width, limits: thickness }] : [], front.x + w + 8, width - 4)
  const size = (value: number) => textWidth(formatMm(value), text) + 12
  const boxes: Record<string, Box> = {
    plate: front,
    // Where a red ring goes when nothing on the drawing can be ringed.
    callout: { x: onArc(90)[0], y: front.y, width: radius * scale, height: radius * scale },
    note: { x: note[0], y: note[1] - text, width: 56, height: text + 4 },
    width: { x: front.x + w / 2 - size(across) / 2, y: dimensions.below - 13, width: size(across), height: 26 },
    height: { x: dimensions.beside - size(up) / 2, y: front.y + h / 2 - 13, width: size(up), height: 26 },
  }
  for (const s of sizes) boxes[s.name] = sizeBox(s, text)
  for (const f of [...frames, longFrame, endFrame, flatness]) if (f) boxes[f.control.id] = { x: f.x, y: f.y, width: f.shape.width, height: f.shape.height - 1 }
  for (const d of datums) boxes[`datum ${d.letter}`] = datumBox(d)

  const points = stations.map(place)
  return {
    text, scale, edge, front, side, own: points, outline: [place([0, 0]), ...points],
    round: { at: place(center), radius, tip: onArc(18), box: place([center[0] + 0.32 * radius * Math.cos(0.314), center[1] + 0.32 * radius * Math.sin(0.314)]) },
    frames, lead: { from: [Math.max(x + 68, Math.min(x + widest - 10, tip[0] + 8)), under], to: tip }, note,
    flatness, long: longFrame, end: endFrame, datums, dimensions, sizes, boxes,
  }
}
