import { type Control, controlsOn, firstSegment, type CylinderPattern, type Part, type SizeLimits, type Vec2 } from '../engine'
import { flangeOf } from '../parts/flanges'
import { type FrameShape, frameShape } from './cells'
import { formatAbout, formatLimits, formatMm } from './format'
import { textWidth, wavy } from './glyphs'
import { hatched, type SectionEnd, sectionEnds } from './half-layout'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'
import { generalNote, type GeneralNote, generalProfile } from './note'
import { type Block, placeBlocks, type Tidy } from './place'

/** A size, perhaps with how deep it goes, and the frames under it. */
export type FlangeSize = { id: string; x: number; y: number; words: string; deep?: { x: number; words: string } | undefined; box: Box; frames: PlacedFrame[] }
/** Everything on the sheet of a round flange, in pixels. */
export type FlangeLayout = {
  /** The size it was laid out at. A sheet too small for all of it is laid out larger, and then drawn smaller. */
  width: number
  height: number
  text: number
  scale: number
  /** The view onto face A, and the section beside it, with that face on its left. */
  front: Box
  side: Box
  center: Vec2
  /** From the middle: the bore or the lip, and the outside. `hollow` is what is open inside a lip. */
  middle: number
  hollow: number | undefined
  outside: number
  holes: { at: Vec2; radius: number }[]
  index: { at: Vec2; radius: number }
  /** The circles that the holes are on. */
  circles: number[]
  cut: Vec2[][]
  hatch: [Vec2, Vec2][]
  edges: Vec2[][]
  /** Where the wall or the dome is broken off. */
  breaks: Vec2[][]
  section: SectionEnd[]
  centers: Vec2[][]
  /** Heavy chain lines on the side of the part that a projected zone stands on. */
  chains: Vec2[][]
  /** The basic diameters, with their leaders under the same names, and the basic angle between two holes. */
  basics: { name: string; at: Vec2; width: number; text: string }[]
  angle: { arc: Vec2[]; from: [Vec2, Vec2]; to: [Vec2, Vec2]; at: Vec2; width: number; text: string }
  /** How thick it is, and how far a lip stands out. */
  across: (PlacedSize & { edge: number })[]
  sizes: FlangeSize[]
  flat: PlacedFrame | undefined
  datums: PlacedDatum[]
  note: GeneralNote
  leads: Record<string, Vec2[]>
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

/** What a frame on the threads usually needs, kept free so that nothing moves when one is added. */
const USUAL: Control = { id: '', characteristic: 'position', target: { feature: '', attach: 'size' }, composite: false, segments: [{ value: 0.25, diameter: true, projected: 200, datums: ['A', 'B', 'C'].map((letter) => ({ letter })) }] }
const ZOOMS = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58, 0.52]
const SHRINK = [1, 0.92, 0.84, 0.76, 0.68, 0.6]
/** How wide the sign for a depth is, with the room around it. */
export const DEPTH = 17

/** Places both views of a round flange and all its callouts on a sheet of this size. */
export function layoutFlange(part: Part, width: number, height: number): FlangeLayout {
  let made: FlangeLayout | undefined
  for (const tidy of ['clean', 'strict'] as const) for (const zoom of ZOOMS) for (const shrink of SHRINK) made ??= layoutAt(part, width / zoom, height / zoom, shrink, tidy)
  for (let zoom = 0.48; !made && zoom > 0.05; zoom *= 0.9) for (const shrink of SHRINK) made ??= layoutAt(part, width / zoom, height / zoom, shrink, 'loose')
  if (!made) throw new Error(`There is no room for the drawing of ${part.id} on a sheet of ${width} × ${height}`)
  return made
}

const half = ({ min, max }: SizeLimits) => (min + max) / 4

function layoutAt(part: Part, width: number, height: number, shrink: number, tidy: Tidy): FlangeLayout | undefined {
  const body = flangeOf(part)
  if (!body) throw new Error(`${part.id} is not a round flange`)
  const { center: middle, index, outside, pattern, behind, general, thickness } = body
  const text = 16
  const line = Math.round(text * 1.65)
  const lip = middle.material === 'external' ? half(middle.height ?? { min: 0, max: 0 }) * 2 : 0
  const [radius, inner, thick, wall] = [half(outside.size), half(middle.size), 2 * half(thickness), behind.across / 2]
  /** How wide the way through it is. */
  const open = lip ? (behind.inside ?? 0) / 2 : inner
  const goes = 0.34 * wall

  // ---- the views, with the letter of the face between them ----
  const [LEFT, BETWEEN, RIGHT] = [14, DATUM_SIZE + 30, 16]
  const scale = Math.min((width - LEFT - BETWEEN - RIGHT) / (2 * radius + lip + thick + goes), (height - 150) / (2 * radius), 0.6) * shrink
  if (scale * radius < 60) return undefined
  const spare = width - LEFT - BETWEEN - RIGHT - (2 * radius + lip + thick + goes) * scale
  const cx = LEFT + spare * 0.55 + radius * scale
  const cy = height * 0.5
  const face = cx + radius * scale + BETWEEN + spare * 0.15 + lip * scale
  /** The x axis of the part runs to the right, so what the section goes through is above and below. */
  const onFront = ([x, y]: Vec2): Vec2 => [cx + x * scale, cy - y * scale]
  const onSide = (z: number, y: number): Vec2 => [face + z * scale, cy - y * scale]
  const box = ([ax, ay]: Vec2, [bx, by]: Vec2): Box => ({ x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) })
  const holeAt = pattern.centers.map(onFront)
  const hole = half(pattern.size) * scale
  const circle = Math.hypot(...pattern.centers[0] ?? [0, 0])
  const small = { at: onFront(index.centers[0] ?? [0, 0]), radius: Math.max(2.5, half(index.size) * scale) }
  const front = box(onFront([-radius, radius]), onFront([radius, -radius]))
  const side = box(onSide(-lip, radius), onSide(thick + goes, -radius))

  // ---- the section: what is above the axis, and the same below it ----
  const deep = pattern.deep && 2 * half(pattern.deep)
  const [low, high] = [circle - half(pattern.size), circle + half(pattern.size)]
  /** A dome comes in as it goes up. */
  const end = behind.kind === 'dome' ? [Math.sqrt(1 - 0.3 ** 2) * (open + 0.14 * wall) - 0.1 * wall, 0.94 * wall] : [open, wall]
  const [endIn = 0, endOut = 0] = end
  const upper = (way: 1 | -1): Vec2[][] => {
    const at = (list: Vec2[]) => list.map(([z, y]) => onSide(z, way * y))
    const wallEnd: Vec2[] = [[thick, wall], [thick + goes, endOut], [thick + goes, endIn], [thick, open]]
    const root: Vec2[] = lip ? [[-lip, open], [-lip, inner], [0, inner]] : [[0, open]]
    if (deep !== undefined) return [at([[0, low], [deep, low], [deep, high], [0, high], [0, radius], [thick, radius], ...wallEnd, ...root])]
    return [at([[0, high], [0, radius], [thick, radius], [thick, high]]), at([[0, low], [thick, low], ...wallEnd, ...root])]
  }
  const cut = ([1, -1] as const).flatMap(upper)
  const both = (list: Vec2[]) => [1, -1].map((way) => list.map(([z, y]) => onSide(z, way * y)))
  const edges = [[onSide(-lip, open), onSide(-lip, -open)], [onSide(0, open), onSide(0, -open)], ...(deep === undefined ? [...both([[0, high], [0, low]]), ...both([[thick, high], [thick, low]])] : both([[0, high], [0, low]]))].slice(lip ? 0 : 1)
  const breaks = [wavy(onSide(thick + goes, endOut), onSide(thick + goes, -endOut), 2.6)]

  // ---- what is fixed to the views ----
  const letterOf = (feature: string) => part.datumFeatures.find((d) => d.feature === feature)?.letter
  const datums: PlacedDatum[] = [{ letter: letterOf('face') ?? 'A', at: onSide(0, (high + radius) / 2), toward: 'left' }]
  const floor = side.y + side.height
  const across: FlangeLayout['across'] = [{ name: 'thickness', from: face, to: face + thick * scale, at: floor + 15, text: formatAbout(thickness), x: face + (thick * scale) / 2, edge: floor }]
  if (lip && middle.height) {
    const edge = onSide(0, -inner)[1]
    const words = formatLimits(middle.height)
    across.push({ name: 'lip', from: face - lip * scale, to: face, at: edge + 13, text: words, x: Math.min(face - 4 - textWidth(words, text) / 2, face - lip * scale), edge })
  }
  // Between two holes at the lower left.
  const step = (2 * Math.PI) / pattern.centers.length
  const [from, to] = [7 * (Math.PI / 6), 7 * (Math.PI / 6) + step]
  const out = radius * scale + 17
  const polar = (r: number, a: number): Vec2 => [cx + r * Math.cos(a), cy - r * Math.sin(a)]
  const angleText = `${formatMm(360 / pattern.centers.length)}°`
  const angle: FlangeLayout['angle'] = {
    arc: Array.from({ length: 13 }, (_, i) => polar(out, from + ((to - from) * i) / 12)), text: angleText, width: textWidth(angleText, text) + 14,
    from: [polar(circle * scale + hole + 3, from), polar(out + 6, from)], to: [polar(circle * scale + hole + 3, to), polar(out + 6, to)], at: polar(out + 25, (from + to) / 2),
  }
  /** How far a projected zone is drawn out of the face. There is not always room for all of it. */
  const stands = (by: number) => Math.min(BETWEEN - 8, by * scale)
  const chain = (way: 1 | -1, by: number): Vec2[] => { const [x, y] = onSide(0, way * low); return [[x, y], [x - by, y]] }
  const fixed: Record<string, Box> = {
    ...Object.fromEntries(across.map(({ name, text: words, x, at }) => [name, { x: x - textWidth(words, text) / 2, y: at + 4, width: textWidth(words, text), height: 20 }])),
    angle: { x: angle.at[0] - angle.width / 2, y: angle.at[1] - 13, width: angle.width, height: 26 },
    ...Object.fromEntries(datums.map((d) => [`datum ${d.letter}`, datumBox(d)])),
  }

  // ---- the callouts that find their own places ----
  const shape = (control: Control) => frameShape(control, text)
  const callout = (f: CylinderPattern, target: Block['target']) => {
    const words = `${f.statedCount > 1 ? `${f.statedCount}X ` : ''}${f.thread ?? `⌀${formatLimits(f.size)}`}`
    const depth = f.deep && formatLimits(f.deep)
    const list = controlsOn(part, f.id).map((control) => ({ control, shape: shape(control) }))
    const own = f.thread !== undefined
    const rows = own ? Math.max(1, list.length) : list.length
    // As wide as it gets once the player has said how many there are.
    const longest = own && f.statedCount < 2 ? `${pattern.centers.length}X ${words}` : words
    const wide = (w: string) => textWidth(w, text + 1) + (depth ? DEPTH + 4 + textWidth(depth, text + 1) : 0)
    const letter = letterOf(f.id)
    const most = Math.max(wide(longest), ...list.map((l) => l.shape.width), ...(own ? [shape(USUAL).width] : []))
    return { id: f.id, words, depth, list, letter, target, first: wide(words), width: Math.ceil(most / 8) * 8, height: text + 8 + rows * line + (letter ? DATUM_SIZE : 0) }
  }
  // The leader of the pattern comes to a hole at the upper left, and goes past none of the others.
  const [picked] = holeAt.map((at, i) => ({ at, off: Math.hypot(at[0] - (cx - circle * scale * 0.5), at[1] - (cy - circle * scale * 0.87)), i })).sort((a, b) => a.off - b.off)
  const sized = [
    callout(pattern, { center: picked?.at ?? [cx, cy], radius: hole }),
    callout(middle, { center: [cx, cy], radius: inner * scale }),
    callout(outside, { center: [cx, cy], radius: radius * scale }),
    callout(index, { center: small.at, radius: small.radius }),
  ]
  const [flatness] = controlsOn(part, 'face').map((control) => ({ control, shape: shape(control) }))
  const basic = [circle, Math.hypot(...index.centers[0] ?? [0, 0])].map((r, i) => { const words = `⌀${formatMm(2 * r)}`; return { name: i ? 'index circle' : 'circle', r: r * scale, text: words, width: textWidth(words, text) + 14 } })
  const remark = generalNote(generalProfile(general, 'A', 'B', 'C'), text, 'narrow')
  const blocks: Block[] = [
    ...sized.map((c): Block => ({ name: c.id, width: c.width, height: c.height, row: text * 0.62, words: c.first + 4, ...(c.target && { target: c.target }) })),
    ...(flatness ? [{ name: 'flat', width: flatness.shape.width, height: flatness.shape.height, row: line / 2, target: { from: onSide(0, low - 6 / scale), to: onSide(0, (low + inner) / 2), out: [-1, 0] as Vec2 } }] : []),
    ...basic.map((b): Block => ({ name: b.name, width: b.width, height: 26, row: 13, target: { center: [cx, cy], radius: b.r } })),
    { name: 'note', width: remark.width, height: remark.height, row: 0, near: [width, height] },
  ]
  const section = sectionEnds(cx, front.y, front.y + front.height)
  const placed = placeBlocks(blocks, {
    width, height, words: Object.values(fixed),
    // A round view leaves its corners free, so it is taken for a few boxes instead of one, and for more where it is large.
    views: [...(radius * scale > 150 ? [0.17, 0.34, 0.5, 0.64, 0.77, 0.87, 0.94, 0.985] : [0.26, 0.5, 0.71, 0.87, 0.97]).map((k) => box(onFront([-radius * k, radius * Math.sqrt(1 - k * k)]), onFront([radius * k, -radius * Math.sqrt(1 - k * k)]))),
      box(onSide(0, radius), onSide(thick, -radius)), box(onSide(-lip, inner), onSide(thick + goes, -inner)), box(onSide(0, wall), onSide(thick + goes, -wall))],
    lines: [...section.map(({ end: [[x, a], [, z]] }): Box => ({ x: x - 24, y: Math.min(a, z) - 6, width: 28, height: 22 })), ...across.map((a): Box => ({ x: a.from - 20, y: a.at - 5, width: a.to - a.from + 40, height: 10 })),
      // Kept free from the start, or the frame on the face would move once there is one.
      ...(pattern.thread ? ([1, -1] as const).map((way): Box => { const [, [x, y] = [0, 0]] = chain(way, BETWEEN - 8); return { x, y: y - 3, width: BETWEEN - 8, height: 6 } }) : [])],
    holes: [...holeAt.map((at) => ({ of: pattern.id, center: at, radius: hole + 2 })), { of: index.id, center: small.at, radius: small.radius + 2 }],
  }, tidy)
  if (!placed) return undefined
  const spot = (name: string): Vec2 => placed.at[name] ?? [0, 0]

  // ---- in their places ----
  const boxes: Record<string, Box> = { front, side, ...fixed }
  const put = (f: { control: Control; shape: FrameShape }, [x, y]: Vec2): PlacedFrame => {
    boxes[f.control.id] = { x, y, width: f.shape.width, height: f.shape.height - 1 }
    return { control: f.control, shape: f.shape, x, y }
  }
  const sizes = sized.map(({ id, words, depth, list, letter, first, height: tall }): FlangeSize => {
    const [x, y] = spot(id)
    const at: Box = { x, y, width: first, height: text + 6 }
    boxes[`size ${id}`] = at
    if (letter) {
      const d: PlacedDatum = { letter, at: [x + 24, y + tall - DATUM_SIZE], toward: 'down' }
      datums.push(d)
      boxes[`datum ${letter}`] = datumBox(d)
    }
    return { id, x, y: y + text, words, deep: depth === undefined ? undefined : { x: x + textWidth(words, text + 1) + 4, words: depth }, box: at, frames: list.map((f, i) => put(f, [x, y + text + 8 + i * line])) }
  })
  const basics = basic.map((b) => { const [x, y] = spot(b.name); boxes[b.name] = { x, y, width: b.width, height: 26 }; return { name: b.name, at: [x, y] as Vec2, width: b.width, text: b.text } })
  const flat = flatness && put(flatness, spot('flat'))
  const { note, box: noteBox } = remark.at(...spot('note'))
  boxes.note = { ...noteBox, height: note.lines[0]?.rows.length === 2 ? 2 * note.row + 4 : note.size + 6 }
  if (note.frame) put(note.frame, [note.frame.x, note.frame.y])
  const projected = Math.max(0, ...controlsOn(part, pattern.id).map((c) => firstSegment(c).projected ?? 0))
  const cross = ([x, y]: Vec2, by: number): Vec2[][] => [[[x - by, y], [x + by, y]], [[x, y - by], [x, y + by]]]
  return {
    width, height, text, scale, front, side, center: [cx, cy], middle: inner * scale, hollow: lip ? open * scale : undefined, outside: radius * scale,
    holes: holeAt.map((at) => ({ at, radius: hole })), index: small, circles: basic.map((b) => b.r), cut, hatch: cut.flatMap((c) => hatched(c, 9)), edges, breaks, section,
    chains: projected ? ([1, -1] as const).map((way) => chain(way, stands(projected))) : [],
    basics, angle, across, sizes, flat, datums, note, boxes, leads: placed.leads,
    centers: [
      ...cross([cx, cy], radius * scale + 9), ...holeAt.flatMap((at) => { const a = Math.atan2(at[1] - cy, at[0] - cx); const by = hole + 5; return [[[at[0] - by * Math.cos(a), at[1] - by * Math.sin(a)], [at[0] + by * Math.cos(a), at[1] + by * Math.sin(a)]] as Vec2[]] }),
      [onSide(-lip - 12 / scale, 0), onSide(thick + goes + 10 / scale, 0)], ...[1, -1].map((way): Vec2[] => [onSide(-8 / scale, way * circle), onSide((deep ?? thick) + 8 / scale, way * circle)]),
    ],
  }
}
