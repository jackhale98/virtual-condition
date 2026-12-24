import { type Control, controlsOn, type Layer, type Part, type SizeLimits, type Slab, type Vec2 } from '../engine'
import { layersOf, openingsOf, outlineOf } from '../parts/built'
import { type FrameShape, frameShape } from './cells'
import { formatAbout } from './format'
import { textWidth } from './glyphs'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame } from './layout'
import { generalNote, type GeneralNote } from './note'
import { type Block, placeBlocks, type Tidy } from './place'

/** Everything on the sheet of a part made from pieces whose seating face is the player's, in pixels. */
export type FacedLayout = {
  /** The size it was laid out at. A sheet too small for all of it is laid out larger, and then drawn smaller. */
  width: number
  height: number
  text: number
  /** Pixels per mm, the same in both views. */
  scale: number
  /** The part seen straight at its seating face, and with that face on edge. */
  face: Box
  edge: Box
  /** The seating face on edge, from end to end. */
  seat: readonly [Vec2, Vec2]
  /** What can be seen of the part in the first view, and its pieces in the second. */
  outline: Vec2[]
  /** Pieces further back that stand out past it. */
  beyond: Vec2[][]
  steps: Box[]
  openings: { at: Vec2; radius: number }[]
  hidden: Vec2[][]
  centers: Vec2[][]
  /** The thickness: where its words are, and the line that it is measured along, from the face to the back. */
  callout: { x: number; y: number; words: string }
  along: readonly [Vec2, Vec2]
  /** The lines that carry the face and the back on to that line, and the face on to its letter. */
  extensions: Vec2[][]
  onSize: PlacedFrame[]
  onSurface: PlacedFrame[]
  datums: PlacedDatum[]
  /** Locked frames on the sides. */
  locked: PlacedFrame[]
  /** For every surface without a frame of its own. */
  note: GeneralNote
  leads: Record<string, Vec2[]>
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
/** `under`: the face on edge below the view of it. `beside`: to the right of it, for a sheet that is wide and low. */
type Way = 'under' | 'beside'
type Asked = { way: Way; shrink: number; least: number; tidy: Tidy }

/** Sheets smaller than this, in pixels each way, are laid out larger and drawn smaller. No text gets smaller than about 11 pixels. */
const ZOOMS = [1, 0.94, 0.88, 0.82, 0.76, 0.7, 0.64]
/** The views may shrink this far to make room for the callouts, before the whole sheet does. */
const SHRINK = [1, 0.88, 0.76, 0.64]
/** The least height of the view of the face, in pixels. */
const LEAST = 84
/** A hole narrower than this only has its middle marked where it cannot be seen. */
const NARROW = 14

/** The part made from pieces with a thickness that carries the player's frames, if that is what it is. */
export function facedOf(part: Part): { slab: Slab; layers: readonly Layer[] } | undefined {
  const slab = part.features.find((f) => f.kind === 'slab')
  const layers = layersOf(part)
  return slab && layers && { slab, layers }
}

/** Places both views, and all the callouts, on a sheet of this size. */
export function layoutFaced(part: Part, width: number, height: number): FacedLayout {
  /** The larger of the two ways to put the views on the sheet. */
  const larger = (zoom: number, how: Omit<Asked, 'way' | 'shrink'>): FacedLayout | undefined => {
    const found = (['under', 'beside'] as const).flatMap((way) => {
      for (const shrink of SHRINK) { const made = layoutAt(part, width / zoom, height / zoom, { ...how, way, shrink }); if (made) return [made] }
      return []
    })
    return found.sort((a, b) => b.scale - a.scale)[0]
  }
  for (const zoom of ZOOMS) { const made = larger(zoom, { least: LEAST, tidy: 'clean' }); if (made) return made }
  // A drawing that is hard to read can still be made larger by hand. One that is not there cannot.
  for (let zoom = 0.64; zoom > 0.05; zoom *= 0.9) for (const tidy of ['strict', 'loose'] as const) { const made = larger(zoom, { least: 50, tidy }); if (made) return made }
  throw new Error(`There is no room for the drawing of ${part.id} on a sheet of ${width} × ${height}`)
}

function layoutAt(part: Part, width: number, height: number, { way, shrink, least, tidy }: Asked): FacedLayout | undefined {
  const found = facedOf(part)
  if (!found) throw new Error(`${part.id} is not made from pieces with a face to control`)
  const { slab, layers } = found
  const under = way === 'under'
  const text = 16
  const line = Math.round(text * 1.65)
  const outlines = layers.map(outlineOf)
  const [across, up] = [0, 1].map((k) => Math.max(...outlines.flat().map((p) => p[k as 0 | 1]))) as [number, number]
  const depth = middle(slab.size)

  // ---- what the player's callouts need, so that nothing else moves when one is added ----
  const shaped = (control: Control) => ({ control, shape: frameShape(control, text) })
  const controls = controlsOn(part, slab.id)
  const [sized, pointed] = (['size', 'surface'] as const).map((attach) => controls.filter((c) => c.target.attach === attach).map(shaped)) as [{ control: Control; shape: FrameShape }[], { control: Control; shape: FrameShape }[]]
  const words = formatAbout(slab.size)
  const wideOf = (list: readonly { shape: FrameShape }[], usual: number) => Math.max(usual, ...list.map((f) => f.shape.width))
  const callout = { width: wideOf(sized, 7.6 * text), height: text + 9 + Math.max(1, sized.length) * line }
  const frames = { width: wideOf(pointed, 7.6 * text), height: Math.max(1, pointed.length) * line }

  // ---- the views ----
  const [LEFT, RIGHT] = under ? [50, 46] : [DATUM_SIZE + 14, 14]
  // Between the views are the thickness and the frames under it. To the right of the first view is only the letter of the face.
  const [TOP, BETWEEN, BOTTOM] = under ? [10, callout.height + 30, 12] : [callout.height + 46, DATUM_SIZE + 26, DATUM_SIZE + 10]
  const room = under
    ? Math.min((width - LEFT - RIGHT) / across, (height - TOP - BETWEEN - BOTTOM) / (up + depth))
    : Math.min((height - TOP - BOTTOM) / up, (width - LEFT - BETWEEN - RIGHT) / (across + depth))
  const scale = Math.min(room, 3.4) * shrink
  if (up * scale < Math.min(least, up * room)) return undefined
  const [w, h, d] = [across * scale, up * scale, depth * scale]
  const [spareX, spareY] = under ? [width - LEFT - RIGHT - w, height - TOP - BETWEEN - BOTTOM - h - d] : [width - LEFT - BETWEEN - RIGHT - w - d, height - TOP - BOTTOM - h]
  const face: Box = { x: LEFT + spareX * (under ? 0.4 : 0.3), y: TOP + spareY * (under ? 0.1 : 0.5), width: w, height: h }
  const edge: Box = under ? { x: face.x, y: face.y + h + BETWEEN + spareY * 0.35, width: w, height: d } : { x: face.x + w + BETWEEN + spareX * 0.2, y: face.y, width: d, height: h }
  const floor = face.y + h
  const onFace = ([x, y]: Vec2): Vec2 => [face.x + x * scale, floor - y * scale]
  /** A place along the face and a height above it. The face is on top, or on the left. */
  const onEdge = (at: number, z: number): Vec2 => (under ? [edge.x + at * scale, edge.y + z * scale] : [edge.x + z * scale, floor - at * scale])
  const boxOf = ([ax, ay]: Vec2, [bx, by]: Vec2): Box => ({ x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) })
  const alongEdge = ([x, y]: Vec2) => (under ? x : y)
  const steps = layers.map(({ from, to }, i) => { const at = (outlines[i] as Vec2[]).map(alongEdge); return boxOf(onEdge(Math.min(...at), from), onEdge(Math.max(...at), to)) })
  const seat = [onEdge(0, 0), onEdge(under ? across : up, 0)] as const

  // ---- the thickness, with the player's frames under it ----
  const beside = under ? edge.x - 27 : edge.y - 24
  const along = (under ? [[beside, edge.y], [beside, edge.y + d]] : [[edge.x, beside], [edge.x + d, beside]]) as [Vec2, Vec2]
  const own = under ? { x: beside + 14, y: edge.y - callout.height - 13 } : { x: Math.min(edge.x + d / 2 + 14, width - callout.width - 6), y: beside - callout.height - 14 }
  if (own.x < 4 || own.x + callout.width > width - 4) return undefined
  const lead: Vec2[] = under ? [[own.x - 4, own.y + text * 0.65], [beside, own.y + text * 0.65], [beside, edge.y]]
    : [[own.x - 4, own.y + text * 0.65], [own.x - 14, own.y + text * 0.65], [own.x - 14, beside]]
  // It has to come down between the two ends of the line that it is for.
  if (!under && (own.x - 14 < edge.x + 4 || own.x - 14 > edge.x + d - 4)) return undefined
  const letterAt: PlacedDatum['at'] = under ? [edge.x + w + 27, edge.y] : [edge.x, floor - h * 0.24]
  const extensions: Vec2[][] = under
    ? [[[edge.x - 3, edge.y], [beside - 7, edge.y]], [[edge.x - 3, edge.y + d], [beside - 7, edge.y + d]], [[edge.x + w + 3, edge.y], [edge.x + w + 38, edge.y]]]
    : [[[edge.x, edge.y - 3], [edge.x, beside - 7]], [[edge.x + d, edge.y - 3], [edge.x + d, beside - 7]]]

  // ---- what is fixed to the views ----
  const letter = (feature: string | undefined) => part.datumFeatures.find((f) => f.feature === feature)?.letter
  const side = (normal: 'x' | 'y') => part.features.find((f) => f.kind === 'plane' && f.normal === normal)?.id
  const [long, end] = [side('y'), side('x')]
  const datums = [
    { letter: letter(slab.id), at: letterAt, toward: under ? 'down' as const : 'left' as const },
    { letter: letter(long), at: [face.x + w * 0.86, floor] as Vec2, toward: 'down' as const },
    { letter: letter(end), at: [face.x, floor - h * 0.72] as Vec2, toward: 'left' as const },
  ].flatMap((one): PlacedDatum[] => (one.letter ? [{ ...one, letter: one.letter }] : []))
  const fixed: Record<string, Box> = {
    callout: { x: own.x, y: own.y, width: textWidth(words, text + 1), height: text + 6 },
    ...Object.fromEntries(datums.map((one) => [`datum ${one.letter}`, datumBox(one)] as const)),
  }

  // ---- the callouts that find their own places ----
  const straight = (from: Vec2, to: Vec2, out: Vec2) => ({ from, to, out })
  const locked = (feature: string | undefined, target: Block['target']) => part.controls.filter((c) => feature !== undefined && c.target.feature === feature).slice(0, 1).map((c) => ({ ...shaped(c), target }))
  const sides = [
    ...locked(long, straight([face.x + w * 0.12, floor], [face.x + w * 0.76, floor], [0, 1])),
    ...locked(end, straight([face.x, floor - h * 0.6], [face.x, floor - h * 0.1], [-1, 0])),
  ]
  const general = part.controls.find((c) => part.features.some((f) => f.kind === 'edge' && f.id === c.target.feature))
  const remark = generalNote(general, text, width < 400 ? 'narrow' : 'wide')
  const placed = placeBlocks([
    { name: 'surface', ...frames, row: line / 2, target: under ? straight([edge.x + w * 0.3, edge.y], [edge.x + w * 0.96, edge.y], [0, -1]) : straight([edge.x, floor - h * 0.95], [edge.x, floor - h * 0.45], [-1, 0]) },
    ...sides.map(({ control, shape, target }) => ({ name: control.id, width: shape.width, height: shape.height, row: line / 2, ...(target && { target }) })),
    { name: 'note', width: remark.width, height: remark.height, row: 0, near: under ? [width, 0] : [0, 0] },
  ], {
    width, height, views: [face, edge], holes: [], paths: [lead],
    lines: [boxOf([along[0][0] - 7, along[0][1] - (under ? 0 : 7)], [under ? edge.x : along[1][0], under ? along[1][1] : edge.y])],
    words: [...Object.values(fixed), { ...own, ...callout }, { x: Math.min(...lead.map((p) => p[0])) - 1, y: own.y, width: 2, height: (lead.at(-1)?.[1] ?? 0) - own.y }],
  }, tidy)
  if (!placed) return undefined
  const spot = (name: string): Vec2 => placed.at[name] ?? [0, 0]

  // ---- in their places ----
  const boxes: Record<string, Box> = { 'face view': face, 'edge view': edge, ...fixed }
  const put = (list: readonly { control: Control; shape: FrameShape }[], x: number, y: number): PlacedFrame[] => list.map(({ control, shape }, i) => {
    boxes[control.id] = { x, y: y + i * line, width: shape.width, height: shape.height - 1 }
    return { control, shape, x, y: y + i * line }
  })
  const onSize = put(sized, own.x, own.y + text + 9)
  // Their room is as wide as a usual frame. A shorter one goes to where the leader leaves it.
  const [roomX, rowsY] = spot('surface')
  const [leaves, ends] = [placed.leads.surface?.[0]?.[0] ?? roomX, roomX + frames.width]
  const onSurface = pointed.flatMap((one, i) => { const { width: wide } = one.shape; return put([one], Math.min(ends - wide, Math.max(roomX, leaves + (leaves < ends ? 14 : 0) - wide)), rowsY + i * line) })
  const onSides = sides.flatMap((f) => put([f], ...spot(f.control.id)))
  const { note, box: noteBox } = remark.at(...spot('note'))
  // Its frame can be ringed by itself, so the words above it have a box of their own.
  boxes.note = { ...noteBox, height: note.size + 6 }
  if (note.frame) put([note.frame], note.frame.x, note.frame.y)
  const { surface, ...others } = placed.leads
  const openings = openingsOf(part)
  // What is behind the face can only be seen through a pocket in it.
  const seen = openings.filter((o) => o.from === 0 || openings.some((p) => p.from === 0 && p.to >= o.from && p.radius > o.radius && p.at.join() === o.at.join()))
  const cross = ([x, y]: Vec2, r: number): Vec2[][] => [[[x - r, y], [x + r, y]], [[x, y - r], [x, y + r]]]
  const wide = (o: { radius: number }) => 2 * o.radius * scale >= NARROW
  const middles = [...new Set(openings.map((o) => alongEdge(o.at)))]
  const [base = []] = outlines
  const reachOf = (points: readonly Vec2[], k: 0 | 1): Vec2 => { const all = points.map((p) => p[k]); return [Math.min(...all), Math.max(...all)] }
  const standsOut = (points: readonly Vec2[]) => ([0, 1] as const).some((k) => { const [[least, most], [from, to]] = [reachOf(points, k), reachOf(base, k)]; return least < from || most > to })
  return {
    width, height, text, scale, face, edge, seat, outline: (outlines[0] ?? []).map(onFace), beyond: outlines.slice(1).filter(standsOut).map((o) => o.map(onFace)), steps,
    openings: seen.map((o) => ({ at: onFace(o.at), radius: o.radius * scale })),
    hidden: openings.filter(wide).flatMap((o): Vec2[][] => {
      const [a, b] = [alongEdge(o.at) - o.radius, alongEdge(o.at) + o.radius]
      return [[onEdge(a, o.from), onEdge(a, o.to)], [onEdge(b, o.from), onEdge(b, o.to)], ...(o.to < Math.max(...layers.map((l) => l.to)) ? [[onEdge(a, o.to), onEdge(b, o.to)]] : [])]
    }),
    centers: [...openings.filter((o) => o.from === 0).flatMap((o) => cross(onFace(o.at), o.radius * scale + 5)), ...middles.map((at): Vec2[] => [onEdge(at, -6 / scale), onEdge(at, depth + 6 / scale)])],
    callout: { x: own.x, y: own.y + text, words }, along, extensions, onSize, onSurface, datums, locked: onSides, note, boxes,
    leads: { callout: lead, ...others, ...(surface && onSurface.length > 0 && { surface }) },
  }
}
