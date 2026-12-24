import { type Control, controlsOn, type Part, type Vec2 } from '../engine'
import { BORE, END, FEET, OUTSIDE, railOf } from '../parts/rails'
import { type FrameShape, frameShape } from './cells'
import { formatAbout, formatLimits, formatMm } from './format'
import { textWidth } from './glyphs'
import { hatched, type SectionEnd, sectionEnds } from './half-layout'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'
import { generalNote, type GeneralNote, generalProfile } from './note'
import { type Block, placeBlocks, type Tidy } from './place'

/** A size with the frames under it. */
export type RailSize = { x: number; y: number; words: string; box: Box; frames: PlacedFrame[] }
/** Everything on the sheet of a rail, in pixels. */
export type RailLayout = {
  /** The size it was laid out at. A sheet too small for all of it is laid out larger, and then drawn smaller. */
  width: number
  height: number
  text: number
  scale: number
  /** The view from the end, and the section along the axis. */
  end: Box
  side: Box
  /** The end view: the outside, the bore, and behind them the outlet and the foot. */
  center: Vec2
  outside: number
  bore: number
  behind: Vec2[][]
  /** What the section cuts through, and the edges behind that. */
  cut: Vec2[][]
  hatch: [Vec2, Vec2][]
  edges: Vec2[][]
  /** Where the bolts go through a foot, which neither view shows from its open side. */
  hidden: Vec2[][]
  section: SectionEnd[]
  centers: Vec2[][]
  basic: { from: Vec2; to: Vec2; at: number; text: string; aside: { words: Vec2; outer: 'to'; alone: true } }
  long: PlacedSize
  /** By feature: the outside, and the bore with the frames that are on it. */
  sizes: Record<'outside' | 'bore', RailSize>
  /** The frames on the end and on the feet, with how many surfaces the second one is for. */
  flats: { id: string; placed: PlacedFrame; count?: { x: number; y: number; text: string } }[]
  datums: PlacedDatum[]
  note: GeneralNote
  leads: Record<string, Vec2[]>
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

/** What a frame on the bore usually needs, kept free so that nothing moves when it is changed. */
const USUAL: Control = { id: '', characteristic: 'position', target: { feature: '', attach: 'size' }, composite: false, segments: [{ value: 0.25, diameter: true, modifier: 'L', datums: [{ letter: 'A' }] }] }
const ZOOMS = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64, 0.58, 0.52]
const SHRINK = [1, 0.9, 0.8]

/** Places both views of a rail and all its callouts on a sheet of this size. */
export function layoutRail(part: Part, width: number, height: number): RailLayout {
  let made: RailLayout | undefined
  for (const tidy of ['clean', 'strict'] as const) for (const zoom of ZOOMS) for (const shrink of SHRINK) made ??= layoutAt(part, width / zoom, height / zoom, shrink, tidy)
  for (let zoom = 0.48; !made && zoom > 0.05; zoom *= 0.9) for (const shrink of SHRINK) made ??= layoutAt(part, width / zoom, height / zoom, shrink, 'loose')
  if (!made) throw new Error(`There is no room for the drawing of ${part.id} on a sheet of ${width} × ${height}`)
  return made
}

function layoutAt(part: Part, width: number, height: number, shrink: number, tidy: Tidy): RailLayout | undefined {
  const body = railOf(part)
  if (!body || !part.thickness) throw new Error(`${part.id} is not a rail`)
  const { feet, outlets, outside, bore, long, general } = body
  const text = 16
  const line = Math.round(text * 1.65)
  const middle = (size: { min: number; max: number }) => (size.min + size.max) / 4
  const [radius, inside] = [middle(outside.size), middle(bore.size)]
  const half = Math.max(feet.wide / 2, radius)

  // ---- the views, with the datum on the end between them and the dimension to the feet past the other end ----
  const [LEFT, BETWEEN, RIGHT] = [14, DATUM_SIZE + 27, 58]
  const scale = Math.min((width - LEFT - BETWEEN - RIGHT) / (2 * half + long), (height - 220) / (outlets.up + feet.down), 3.2) * shrink
  if (scale < 1.5) return undefined
  const spare = width - LEFT - BETWEEN - RIGHT - (2 * half + long) * scale
  const cx = LEFT + spare * 0.3 + half * scale
  const x0 = cx + half * scale + BETWEEN + spare * 0.1
  // A little above the middle, because the length goes under the feet.
  const axis = height * 0.47 + ((outlets.up - feet.down) / 2) * scale
  const onEnd = (x: number, y: number): Vec2 => [cx + x * scale, axis - y * scale]
  const onSide = (z: number, y: number): Vec2 => [x0 + z * scale, axis - y * scale]
  const box = ([ax, ay]: Vec2, [bx, by]: Vec2): Box => ({ x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) })
  const [w, s, floor, deck] = [feet.wide / 2, outlets.size / 2, -feet.down, feet.thick - feet.down]
  const rect = (at: (a: number, b: number) => Vec2, a0: number, a1: number, b0: number, b1: number): Vec2[] => [at(a0, b0), at(a1, b0), at(a1, b1), at(a0, b1)]
  const holes = [...outlets.at].sort((a, b) => a - b)
  // The wall above the bore comes in lengths, from one outlet's hole to the next.
  const drilled = [-Infinity, ...holes, Infinity]
  const upper = drilled.slice(1).map((next, i): Vec2[] => {
    const before = drilled[i] ?? -Infinity
    const [from, to] = [before === -Infinity ? 0 : before + outlets.hole / 2, next === Infinity ? long : next - outlets.hole / 2]
    return [
      onSide(from, inside), onSide(to, inside),
      ...(next === Infinity ? [onSide(to, radius)] : [onSide(to, outlets.up), onSide(next - s, outlets.up), onSide(next - s, radius)]),
      ...(before === -Infinity ? [onSide(from, radius)] : [onSide(before + s, radius), onSide(before + s, outlets.up), onSide(from, outlets.up)]),
    ]
  })
  const lower: Vec2[] = [onSide(long, -inside), onSide(0, -inside), onSide(0, -radius),
    ...[...feet.at].sort((a, b) => a - b).flatMap((at) => [onSide(at - feet.long / 2, -radius), onSide(at - feet.long / 2, floor), onSide(at + feet.long / 2, floor), onSide(at + feet.long / 2, -radius)]), onSide(long, -radius)]
  const cut = [...upper, lower]
  const [endTop, endLow] = [onEnd(0, outlets.up), onEnd(0, floor)]
  const end = box(onEnd(-half, outlets.up), onEnd(half, floor))
  const side = box(onSide(0, outlets.up), onSide(long, floor))
  const bolt = w - feet.hole / 2 - 2

  // ---- what is fixed to the views ----
  const past = side.x + side.width
  const basic = { from: [past + 4, axis] as Vec2, to: onSide(Math.max(...feet.at) + feet.long / 2 + 4 / scale, floor), at: past + 28, text: formatMm(feet.down), aside: { words: [past + 28, side.y + side.height + 34] as Vec2, outer: 'to' as const, alone: true as const } }
  const basicWide = basic.text.length * text * 0.66 + 12
  const length = formatAbout(part.thickness)
  // Under the datum on the feet, which would otherwise stand on this line.
  const longAt = side.y + side.height + DATUM_SIZE + 14
  const across: PlacedSize = { name: 'length', from: side.x, to: past, at: longAt, text: length, x: side.x + side.width / 2 }
  const letterOf = (feature: string) => part.datumFeatures.find((d) => d.feature === feature)?.letter
  const lastFoot = Math.max(...feet.at)
  const datums: PlacedDatum[] = [
    { letter: letterOf(END) ?? 'B', at: onSide(0, -(radius + inside) / 2), toward: 'left' },
    { letter: letterOf(FEET) ?? 'C', at: onSide(lastFoot, floor), toward: 'down' },
  ]
  const fixed: Record<string, Box> = {
    'up to the axis': { x: basic.at - basicWide / 2, y: basic.aside.words[1] - 13, width: basicWide, height: 26 },
    length: { x: across.x - textWidth(length, text) / 2, y: longAt + 4, width: textWidth(length, text), height: 20 },
    ...Object.fromEntries(datums.map((d) => [`datum ${d.letter}`, datumBox(d)])),
  }

  // ---- the callouts that find their own places ----
  const shape = (control: Control) => frameShape(control, text)
  const sized = ([OUTSIDE, BORE] as const).map((id) => {
    const words = `⌀${formatLimits((id === OUTSIDE ? outside : bore).size)}`
    const list = controlsOn(part, id).map((control) => ({ control, shape: shape(control) }))
    const rows = id === BORE ? Math.max(1, list.length) : list.length
    const wide = Math.max(textWidth(words, text + 1), ...list.map((f) => f.shape.width), ...(id === BORE ? [shape(USUAL).width] : []))
    return { id, words, list, width: Math.ceil(wide / 8) * 8, height: text + 8 + rows * line + (letterOf(id) ? DATUM_SIZE : 0) }
  })
  const COUNT = 32
  const flat = [END, FEET].flatMap((id) => controlsOn(part, id).slice(0, 1).map((control) => ({ id, control, shape: shape(control), lead: id === FEET && feet.at.length > 1 ? COUNT : 0 })))
  const remark = generalNote(generalProfile(general, 'A', 'B', 'C'), text, 'narrow')
  const firstFoot = Math.min(...feet.at)
  const blocks: Block[] = [
    ...sized.map(({ id, words, width: wide, height: tall }): Block => ({ name: id, width: wide, height: tall, row: text * 0.62, words: textWidth(words, text + 1) + 4, target: { center: [cx, axis], radius: (id === OUTSIDE ? radius : inside) * scale } })),
    ...flat.map(({ id, shape: f, lead }): Block => ({
      name: id, width: f.width + lead, height: f.height, row: line / 2,
      target: id === END ? { from: onSide(0, inside + (radius - inside) * 0.35), to: onSide(0, inside + (radius - inside) * 0.75), out: [-1, 0] }
        : { from: onSide(firstFoot - feet.long * 0.4, floor), to: onSide(firstFoot + feet.long * 0.4, floor), out: [0, 1] },
    })),
    { name: 'note', width: remark.width, height: remark.height, row: 0, near: [width, height] },
  ]
  const section = sectionEnds(cx, endTop[1], endLow[1])
  const placed = placeBlocks(blocks, {
    width, height, words: Object.values(fixed),
    views: [box(onEnd(-radius, radius), onEnd(radius, -radius)), box(onEnd(-w, deck), onEnd(w, floor)), box(onEnd(-s, outlets.up), onEnd(s, radius)), box(onSide(0, radius), onSide(long, -radius)),
      ...outlets.at.map((at) => box(onSide(at - s, outlets.up), onSide(at + s, radius))), ...feet.at.map((at) => box(onSide(at - feet.long / 2, -radius), onSide(at + feet.long / 2, floor)))],
    lines: [...section.map(({ end: [[x, a], [, z]] }): Box => ({ x: x - 24, y: Math.min(a, z) - 6, width: 28, height: 22 })), { x: side.x - 2, y: longAt - 5, width: side.width + 4, height: 10 }, { x: past, y: axis - 20, width: 32, height: feet.down * scale + 41 }],
    holes: [{ of: BORE, center: [cx, axis], radius: inside * scale + 3 }],
  }, tidy)
  if (!placed) return undefined
  const spot = (name: string): Vec2 => placed.at[name] ?? [0, 0]

  // ---- in their places ----
  const boxes: Record<string, Box> = { end, side, ...fixed }
  const put = (f: { control: Control; shape: FrameShape }, [x, y]: Vec2): PlacedFrame => {
    boxes[f.control.id] = { x, y, width: f.shape.width, height: f.shape.height - 1 }
    return { control: f.control, shape: f.shape, x, y }
  }
  const [out, own] = sized.map(({ id, words, list, height: tall }): RailSize => {
    const [x, y] = spot(id)
    const at: Box = { x, y, width: textWidth(words, text + 1), height: text + 6 }
    boxes[`size ${id}`] = at
    const letter = letterOf(id)
    if (letter) {
      const d: PlacedDatum = { letter, at: [x + 24, y + tall - DATUM_SIZE], toward: 'down' }
      datums.push(d)
      boxes[`datum ${letter}`] = datumBox(d)
    }
    return { x, y: y + text, words, box: at, frames: list.map((f, i) => put(f, [x, y + text + 8 + i * line])) }
  }) as [RailSize, RailSize]
  const flats = flat.map((f) => {
    const [x, y] = spot(f.id)
    if (!f.lead) return { id: f.id, placed: put(f, [x, y]) }
    boxes['how many feet'] = { x, y: y + 3, width: f.lead - 6, height: text + 4 }
    return { id: f.id, placed: put(f, [x + f.lead, y]), count: { x, y: y + line / 2 + text * 0.35, text: `${feet.at.length}X` } }
  })
  const { note, box: noteBox } = remark.at(...spot('note'))
  boxes.note = { ...noteBox, height: note.lines[0]?.rows.length === 2 ? 2 * note.row + 4 : note.size + 6 }
  if (note.frame) put(note.frame, [note.frame.x, note.frame.y])
  const level = (at: (a: number, b: number) => Vec2, a0: number, a1: number, b: number) => [at(a0, b), at(a1, b)]
  return {
    width, height, text, scale, end, side, cut, section, basic, datums, flats, note, boxes, leads: placed.leads,
    long: across, center: [cx, axis], outside: radius * scale, bore: inside * scale, sizes: { outside: out, bore: own },
    behind: [rect(onEnd, -s, s, 0, outlets.up), rect(onEnd, -w, w, floor, deck)],
    hatch: cut.flatMap((c) => hatched(c, 9)),
    // The bore's far side, and where the top of a foot goes on behind the tube.
    edges: [level(onSide, 0, long, inside), level(onSide, 0, long, -inside)],
    hidden: [-1, 1].flatMap((way) => [-1, 1].map((edge) => [onEnd(way * bolt + (edge * feet.hole) / 2, floor), onEnd(way * bolt + (edge * feet.hole) / 2, deck)])),
    centers: [
      [[cx - half * scale - 8, axis], [cx + radius * scale + 9, axis]], [[cx, endTop[1] - 6], [cx, endLow[1] + 6]],
      [[side.x - 10, axis], [past + 34, axis]], ...holes.map((z): Vec2[] => [onSide(z, outlets.up + 5 / scale), onSide(z, inside - 1)]), ...[-1, 1].map((way): Vec2[] => [onEnd(way * bolt, deck + 1.5), onEnd(way * bolt, floor - 1.5)]),
    ],
  }
}
