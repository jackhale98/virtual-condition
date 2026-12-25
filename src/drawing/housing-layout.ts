import { type Control, controlsOn, type CylinderPattern, type HousingStep, type Part, type Vec2 } from '../engine'
import { housingOf } from '../parts/housings'
import { type FrameShape, frameShape } from './cells'
import { formatAbout, formatLimits } from './format'
import { textWidth } from './glyphs'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'
import { generalNote, type GeneralNote, generalProfile } from './note'
import { type Block, crosses, placeBlocks, type Tidy } from './place'

/** A diameter: the line across that says how large it is, with the words at one end of it and the frames under those. */
export type HousingSize = {
  id: string
  words: string
  at: Vec2
  box: Box
  /** From the words to the far edge of the surface. */
  line: Vec2[]
  /** The two edges that the line is between, the upper one first, and the lines that carry them out to it. */
  between: readonly [Vec2, Vec2]
  out: [Vec2, Vec2][]
  /** The surface itself, above the axis and below it. */
  edges: readonly [[Vec2, Vec2], [Vec2, Vec2]]
  frames: PlacedFrame[]
}
/** Everything on the sheet of a round housing, in pixels. */
export type HousingLayout = {
  /** The size it was laid out at. A sheet too small for all of it is laid out larger, and then drawn smaller. */
  width: number
  height: number
  text: number
  scale: number
  /** What is cut through, and what is open. All of the first together are one piece, and the second are taken out of that. */
  solid: Vec2[][]
  open: Vec2[][]
  hatch: [Vec2, Vec2][]
  /** The edges that are seen inside, past the cut. */
  behind: [Vec2, Vec2][]
  axis: [Vec2, Vec2]
  sizes: HousingSize[]
  length: PlacedSize & { edge: readonly [number, number] }
  /** The frames on the two flat faces, with their leaders under the same names. */
  flats: { id: string; frame: PlacedFrame }[]
  datums: PlacedDatum[]
  note: GeneralNote
  leads: Record<string, Vec2[]>
  /** What a callout may not cover, and everything that must stay on the sheet and off the others. */
  views: Box[]
  boxes: Record<string, Box>
}

/** What the player's frame usually needs, kept free so that nothing moves when one is added. */
const USUAL: Control = { id: '', characteristic: 'position', target: { feature: '', attach: 'size' }, composite: false, segments: [{ value: 0.25, diameter: true, modifier: 'M', datums: ['A', 'B'].map((letter) => ({ letter })) }] }
const TEXT = 16
const ROW = Math.round(TEXT * 1.65)
/** From the top of a callout to its first frame, and how far down the middle of its words is. */
const [HEAD, MIDDLE] = [TEXT + 8, TEXT * 0.62] as const
/** How far past the part a line across it runs, between a line and its words, and around a callout. */
const [PAST, BESIDE, CLEAR, EDGE] = [18, 13, 12, 8] as const
const ZOOMS = [1, 0.92, 0.84, 0.76, 0.7, 0.64, 0.58, 0.52]
const [MOST, LEAST, FINER] = [3.6, 1.5, 0.93] as const

/** Places the section through a round housing, and all its callouts, on a sheet of this size. `own` are the player's features. */
export function layoutHousing(part: Part, width: number, height: number, own: readonly string[] = []): HousingLayout {
  // A little smaller is better than a line that is hard to read, but only a little.
  for (const [tidy, zooms] of [['clean', ZOOMS.slice(0, 3)], ['strict', ZOOMS]] as const) for (const zoom of zooms) for (let scale: number = MOST; scale > LEAST; scale *= FINER) {
    const made = layoutAt(part, width / zoom, height / zoom, scale, own, tidy)
    if (made) return made
  }
  for (let zoom = 0.48; zoom > 0.05; zoom *= 0.9) for (let scale: number = MOST; scale > 1; scale *= FINER) {
    const made = layoutAt(part, width / zoom, height / zoom, scale, own, 'loose')
    if (made) return made
  }
  throw new Error(`There is no room for the drawing of ${part.id} on a sheet of ${width} × ${height}`)
}

type Length = { id: string | undefined; from: number; to: number; across: readonly [number, number] }
/** Each length with where it starts, and radii in place of diameters. */
const lengths = (steps: readonly HousingStep[], from: number): Length[] => steps.map((s, i) => ({ id: s.feature, from: steps[i - 1]?.to ?? from, to: s.to, across: [s.across[0] / 2, s.across[1] / 2] }))
const overlap = (a: Box, b: Box, gap: number) => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap
const boxOf = (points: readonly Vec2[]): Box => {
  const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])]
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y }
}
const wheel = ([x, y]: Vec2, radius: number, steps = 60): Vec2[] => Array.from({ length: steps }, (_, i) => [x + radius * Math.cos((i / steps) * 2 * Math.PI), y + radius * Math.sin((i / steps) * 2 * Math.PI)])

/** One way of placing a diameter: where its line runs, up or down to the words, and on which side of the line those are. */
type Way = { block: Box; line: Vec2[]; x: number; up: boolean; cost: number }

function layoutAt(part: Part, width: number, height: number, scale: number, own: readonly string[], tidy: Tidy): HousingLayout | undefined {
  const body = housingOf(part)
  if (!body || !part.thickness) throw new Error(`${part.id} is not a round housing`)
  const { from, outside, inside, scroll, rounds, long, general } = body
  const [outer, inner] = [lengths(outside, from), lengths(inside, from)]
  const end = outer.at(-1)?.to ?? long
  // ---- the section, with its axis at 0 and face A at 0. The sheet is put around it once the callouts have their places. ----
  const at = (u: number, r: number): Vec2 => [u * scale, -r * scale]
  const tubes = scroll ? ([1, -1] as const).map((way, i) => { const size = scroll.size[i] ?? 0; return { center: at(scroll.low + size, way * (scroll.inside + size)), size: size * scale, wall: (size + scroll.wall) * scale } }) : []
  const profile = (list: readonly Length[], way: 1 | -1): Vec2[] => list.flatMap((l) => [at(l.from, way * l.across[0]), at(l.to, way * l.across[1])])
  const solid = [...([1, -1] as const).map((way) => [...profile(outer, way), ...profile(inner, way).reverse()]), ...tubes.map((t) => wheel(t.center, t.wall))]
  const open = [...tubes.map((t) => wheel(t.center, t.size)), [...profile(inner, 1), ...profile(inner, -1).reverse()]]
  const views = [
    ...outer.flatMap((l): Box[] => {
      // A cone is taken for a few boxes, so that a callout can stand beside its narrow end.
      const parts = l.across[0] === l.across[1] ? 1 : 4
      return Array.from({ length: parts }, (_, i) => { const [a, b] = [i / parts, (i + 1) / parts].map((t) => l.from + (l.to - l.from) * t) as [number, number]; const r = Math.max(...[i / parts, (i + 1) / parts].map((t) => l.across[0] + (l.across[1] - l.across[0]) * t)); return boxOf([at(a, r), at(b, -r)]) })
    }),
    ...tubes.flatMap((t) => [0.45, 0.8, 1].map((k): Box => { const [w, h] = [t.wall * k, t.wall * Math.sqrt(1 - k * k * 0.98)]; return { x: t.center[0] - w, y: t.center[1] - h, width: 2 * w, height: 2 * h } })),
  ]
  const whole = boxOf([...solid.flat()])

  // ---- the diameters ----
  const letterOf = (feature: string) => part.datumFeatures.find((d) => d.feature === feature)?.letter
  const shape = (control: Control) => frameShape(control, TEXT)
  const places = [...outer, ...inner]
  const sized = rounds.map((feature: CylinderPattern) => {
    const place = places.find((l) => l.id === feature.id)
    if (!place) throw new Error(`Nothing on ${part.id} is drawn for "${feature.id}"`)
    const words = `⌀${formatLimits(feature.size)}`
    const list = controlsOn(part, feature.id).map((control) => ({ control, shape: shape(control) }))
    const yours = own.includes(feature.id)
    const wide = Math.max(textWidth(words, TEXT + 1), ...list.map((f) => f.shape.width), ...(yours ? [shape(USUAL).width] : []))
    const letter = letterOf(feature.id)
    return { id: feature.id, place, words, list, letter, outward: feature.material === 'external', first: textWidth(words, TEXT + 1), width: Math.ceil(wide / 8) * 8, height: HEAD + Math.max(yours ? 1 : 0, list.length) * ROW + (letter ? DATUM_SIZE : 0) }
  })
  /** How high the part reaches above its axis, or how low, anywhere from one place to the other. */
  const reaches = (x0: number, x1: number, up: boolean): number | undefined => {
    const over = views.filter((v) => v.x < x1 + CLEAR && x0 - CLEAR < v.x + v.width)
    return over.length ? up ? Math.min(...over.map((v) => v.y)) : Math.max(...over.map((v) => v.y + v.height)) : undefined
  }
  const waysFor = ({ place: { from: a, to: b, across: [r] }, outward, width: wide, height: tall }: (typeof sized)[number]): Way[] => {
    const past = outward && b === end ? 'right' : outward && a === from ? 'left' : undefined
    const [x0, x1] = [a * scale, b * scale]
    const inset = Math.min(8, (x1 - x0) / 2)
    const lines = past ? [past === 'right' ? x1 + PAST : x0 - PAST] : [...new Set([x0 + inset, (x0 + x1) / 2, x1 - inset])]
    return lines.flatMap((x) => [true, false].flatMap((up) => (past ? [past] : ['right', 'left'] as const).flatMap((side): Way[] => {
      const left = side === 'right' ? x + BESIDE : x - BESIDE - wide
      const [edge, limit] = [(up ? -r : r) * scale, reaches(left, left + wide, up)]
      // The line goes on to the first row of the callout, so that has to be past the part where the line comes out of it.
      const own = reaches(x - 4 + CLEAR, x + 4 - CLEAR, up) ?? edge
      const y = up ? Math.min(own - 12 - MIDDLE, edge - 14 - MIDDLE, ...(limit === undefined ? [] : [limit - CLEAR - tall])) : Math.max(own + 12, edge + 16, ...(limit === undefined ? [] : [limit + CLEAR]))
      // Through the channel of the scroll it would be taken for one of its lines.
      const inTube = !past && tubes.some((t) => (t.center[1] < 0) === up && Math.abs(t.center[0] - x) < t.wall + 3)
      if (inTube && tidy === 'clean') return []
      const block = { x: left, y, width: wide, height: tall }
      const middle = past || Math.abs(x - (x0 + x1) / 2) < 1
      return [{ block, x, up, line: [[side === 'right' ? left - 4 : left + wide + 4, y + MIDDLE], [x, y + MIDDLE], [x, up ? r * scale : -r * scale]], cost: Math.abs(y + MIDDLE - edge) + (inTube ? 120 : 0) + (middle ? 0 : 15) }]
    })))
  }
  /** The length, above the part or below it. */
  const thick = formatAbout(part.thickness)
  const lengthAt = (up: boolean): HousingLayout['length'] & { box: Box; up: boolean } => {
    const [x0, x1] = [0, long * scale]
    const limit = reaches(x0 + CLEAR, x1 - CLEAR, up) ?? 0
    const y = up ? limit - 15 : limit + 15
    const [first, last] = [outer.find((l) => l.from === 0) ?? outer[0], outer.findLast((l) => l.to <= long)] as [Length, Length]
    const way = up ? -1 : 1
    const wide = textWidth(thick, TEXT)
    return { up, name: 'length', from: x0, to: x1, at: y, text: thick, x: (x0 + x1) / 2, edge: [way * first.across[0] * scale, way * last.across[1] * scale], box: { x: (x0 + x1) / 2 - wide / 2, y: up ? y - 26 : y + 4, width: wide, height: 20 } }
  }
  /** The two lines that carry its ends out to it. */
  const carried = ({ from: x0, to: x1, at: y, edge }: HousingLayout['length']): Box[] => [x0, x1].map((x, i) => { const e = edge[i as 0 | 1]; return { x: x - 1, y: Math.min(y, e), width: 2, height: Math.abs(y - e) } })
  const all = sized.map(waysFor)
  const picks = all.reduce<Way[][]>((lists, ways) => lists.flatMap((list) => ways.flatMap((way) => {
    const clash = list.some((other) => overlap(other.block, way.block, 8) || crosses(other.line, grow(way.block, 6)) || crosses(way.line, grow(other.block, 6)) || Math.abs(other.x - way.x) < 16)
    return clash || views.some((v) => overlap(v, way.block, 6)) ? [] : [[...list, way]]
  })), [[]])
  const sets = picks.flatMap((list) => [true, false].flatMap((up) => {
    const length = lengthAt(up)
    const line: Box = { x: length.from - 4, y: length.at - 6, width: length.to - length.from + 8, height: 12 }
    const beside = carried(length)
    if (list.some((w) => overlap(w.block, length.box, 8) || overlap(w.block, line, 4) || crosses(w.line, grow(length.box, 4)) || crosses(w.line, line) || beside.some((b) => overlap(w.block, b, 6) || crosses(w.line, b)))) return []
    const around = boxOf([whole, length.box, ...list.map((w) => w.block)].flatMap((b): Vec2[] => [[b.x, b.y], [b.x + b.width, b.y + b.height]]))
    if (around.width > width - 2 * EDGE || around.height > height - 2 * EDGE) return []
    return [{ list, length, around, cost: list.reduce((sum, w) => sum + w.cost, 0) + around.height }]
  })).sort((a, b) => a.cost - b.cost)

  // ---- the callouts on the flat faces, and the note ----
  const flat = part.features.filter((f) => f.kind === 'plane').flatMap((f) => controlsOn(part, f.id).slice(0, 1).map((control) => ({ id: f.id, control, shape: shape(control), letter: letterOf(f.id) })))
  /** From where to where such a face can be seen from its own side, away from the axis. */
  const strip = (id: string): { u: number; r: Vec2; out: 1 | -1 } => {
    const left = letterOf(id) === 'A'
    const u = left ? 0 : long
    const [before, after] = [outer.find((l) => l.to === u)?.across[1], outer.find((l) => l.from === u)?.across[0]]
    const bore = (left ? inner.find((l) => l.from === u) : inner.findLast((l) => l.to === u))?.across[left ? 0 : 1] ?? 0
    return left ? { u, r: [before ?? bore, after ?? 0], out: -1 } : { u, r: [after ?? bore, before ?? 0], out: 1 }
  }
  const remark = generalNote(generalProfile(general, 'A', 'B'), TEXT, 'narrow')
  for (const { list, length, around } of sets.slice(0, 4)) for (const flip of flat.length > 1 ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const : [[-1, -1], [1, 1]] as const) {
    const [dx, dy] = [(width - around.width) / 2 - around.x, (height - around.height) / 2 - around.y]
    const by = ([x, y]: Vec2): Vec2 => [x + dx, y + dy]
    const moved = (b: Box): Box => ({ ...b, x: b.x + dx, y: b.y + dy })
    const blocks: Block[] = [
      ...flat.map(({ id, shape: f, letter }, i): Block => {
        const { u, r: [r0, r1], out } = strip(id)
        const way = flip[i] ?? -1
        return { name: id, width: f.width, height: f.height + (letter ? DATUM_SIZE : 0), row: ROW / 2, ...(letter && { words: f.width }), target: { from: by(at(u, way * (r0 + (r1 - r0) * 0.3))), to: by(at(u, way * (r0 + (r1 - r0) * 0.8))), out: [out, 0] } }
      }),
      { name: 'note', width: remark.width, height: remark.height, row: 0, near: [width, height] },
    ]
    const paths = list.map((w) => w.line.map(by))
    const placed = placeBlocks(blocks, {
      width, height, views: views.map(moved), words: [...list.map((w) => moved(w.block)), moved(length.box)], holes: [], paths,
      lines: [moved({ x: length.from - 4, y: length.at - 5, width: length.to - length.from + 8, height: 10 }), ...carried(length).map(moved), ...paths.map((p): Box => { const [a, b] = p.slice(-2) as [Vec2, Vec2]; return { x: a[0] - 5, y: Math.min(a[1], b[1]), width: 10, height: Math.abs(a[1] - b[1]) } })],
    }, tidy)
    if (placed) return finish({ list, length, placed, by, moved })
  }
  return undefined

  function finish({ list, length, placed, by, moved }: { list: readonly Way[]; length: ReturnType<typeof lengthAt>; placed: NonNullable<ReturnType<typeof placeBlocks>>; by: (p: Vec2) => Vec2; moved: (b: Box) => Box }): HousingLayout {
    const boxes: Record<string, Box> = { length: moved(length.box) }
    const datums: PlacedDatum[] = []
    const put = (f: { control: Control; shape: FrameShape }, [x, y]: Vec2): PlacedFrame => {
      boxes[f.control.id] = { x, y, width: f.shape.width, height: f.shape.height - 1 }
      return { control: f.control, shape: f.shape, x, y }
    }
    const name = (letter: string | undefined, spot: Vec2) => {
      if (!letter) return
      const d: PlacedDatum = { letter, at: spot, toward: 'down' }
      datums.push(d)
      boxes[`datum ${letter}`] = datumBox(d)
    }
    const spot = (id: string): Vec2 => placed.at[id] ?? [0, 0]
    const sizes = sized.map(({ id, place: { from: a, to: b, across: [r0, r1] }, words, list: frames, letter, first }, i): HousingSize => {
      const { block, line, x } = list[i] as Way
      const { x: left, y, width: wide, height: tall } = moved(block)
      const toLeft = block.x < x
      const start = (across: number) => (toLeft ? left + wide - across : left)
      const box: Box = { x: start(first), y, width: first, height: TEXT + 6 }
      boxes[`size ${id}`] = box
      name(letter, [toLeft ? left + wide - 24 : left + 24, y + tall - DATUM_SIZE])
      const surface = (way: 1 | -1): [Vec2, Vec2] => [by(at(a, way * r0)), by(at(b, way * r1))]
      const beyond = x > b * scale ? b : x < a * scale ? a : undefined
      return {
        id, words, box, at: [box.x, y + TEXT], line: line.map(by), edges: [surface(1), surface(-1)], between: [by([x, -r0 * scale]), by([x, r0 * scale])],
        out: beyond === undefined ? [] : ([1, -1] as const).map((way) => { const side = beyond === b ? 1 : -1; const [px, py] = at(beyond, way * r0); return [by([px + side * 3, py]), by([x + side * 5, py])] }),
        frames: frames.map((f, n) => put(f, [start(f.shape.width), y + HEAD + n * ROW])),
      }
    })
    const flats = flat.map((f) => { const [x, y] = spot(f.id); name(f.letter, [x + 24, y + f.shape.height]); return { id: f.id, frame: put(f, [x, y]) } })
    const { note, box: noteBox } = remark.at(...spot('note'))
    boxes.note = { ...noteBox, height: note.lines[0]?.rows.length === 2 ? 2 * note.row + 4 : note.size + 6 }
    if (note.frame) put(note.frame, [note.frame.x, note.frame.y])
    const [cut, holes] = [solid.map((s) => s.map(by)), open.map((s) => s.map(by))]
    const [ox, oy] = by([0, 0])
    return {
      width, height, text: TEXT, scale, solid: cut, open: holes, hatch: hatchedWithout(cut, holes, 9), sizes, flats, datums, note, boxes, leads: placed.leads, views: views.map(moved),
      behind: inner.slice(1).flatMap((l, i): [Vec2, Vec2][] => { const before = inner[i]?.across[1] ?? 0; const r = Math.max(before, l.across[0]); return [[by(at(l.from, r)), by(at(l.from, -r))]] }),
      axis: [by([whole.x - 10, 0]), by([whole.x + whole.width + 10, 0])],
      length: { name: length.name, text: length.text, from: length.from + ox, to: length.to + ox, x: length.x + ox, at: length.at + oy, edge: [length.edge[0] + oy, length.edge[1] + oy] },
    }
  }
}

const grow = ({ x, y, width, height }: Box, by: number): Box => ({ x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by })

/** Slanted lines across everything that is solid, and not across what is open. */
export function hatchedWithout(solid: readonly (readonly Vec2[])[], open: readonly (readonly Vec2[])[], gap: number): [Vec2, Vec2][] {
  // Turned so that the lines run level, which makes where they enter and leave easy to find.
  const s = Math.SQRT1_2
  const turned = (shape: readonly Vec2[]) => shape.map(([x, y]): Vec2 => [(x - y) * s, (x + y) * s])
  const back = (u: number, v: number): Vec2 => [(u + v) * s, (v - u) * s]
  const [within, without] = [solid.map(turned), open.map(turned)]
  const spans = (shape: readonly Vec2[], v: number): Vec2[] => {
    const us = shape.flatMap((a, i) => { const b = shape[(i + 1) % shape.length] as Vec2; return (a[1] <= v) === (b[1] <= v) ? [] : [a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1])] }).sort((a, b) => a - b)
    return us.flatMap((u, i): Vec2[] => (i % 2 ? [] : [[u, us[i + 1] ?? u]]))
  }
  const vs = within.flat().map((p) => p[1])
  const lines: [Vec2, Vec2][] = []
  for (let v = Math.ceil(Math.min(...vs) / gap) * gap + 0.01; v < Math.max(...vs); v += gap) {
    const joined = within.flatMap((shape) => spans(shape, v)).sort((a, b) => a[0] - b[0]).reduce<Vec2[]>((list, [a, b]) => { const last = list.at(-1); if (!last || a > last[1]) return [...list, [a, b]]; return [...list.slice(0, -1), [last[0], Math.max(last[1], b)]] }, [])
    const left = without.flatMap((shape) => spans(shape, v)).reduce<Vec2[]>((list, [a, b]) => list.flatMap(([u0, u1]): Vec2[] => (b <= u0 || a >= u1 ? [[u0, u1]] : [[u0, a], [b, u1]].filter((p): p is [number, number] => (p[1] ?? 0) - (p[0] ?? 0) > 0))), joined)
    for (const [a, b] of left) if (b - a > 1) lines.push([back(a, v), back(b, v)])
  }
  return lines
}
