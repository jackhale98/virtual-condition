import { type Control, controlsOn, type CylinderPattern, type Edge, type Part, type SizeLimits, type Vec2 } from '../engine'
import { type FrameShape, frameShape } from './cells'
import { formatAbout, formatLimits, formatMm } from './format'
import { textWidth } from './glyphs'
import { chooseLeads } from './leaders'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize, SIZE_ROW, sizeBox, sizeRow } from './layout'

export type PlacedBasic = { name: string; from: Vec2; to: Vec2; at: number; text: string; upright: boolean }

/** Everything on the sheet of a part with one bore or one boss, ready to be drawn. All in pixels. */
export type BoreLayout = {
  text: number
  /** Pixels per mm, the same in both views. */
  scale: number
  front: Box
  side: Box
  /** The feature the sheet is about. */
  bore: { id: string; at: Vec2; radius: number; material: CylinderPattern['material'] }
  /** The lines of both views: edges that can be seen, edges that cannot, and center lines. */
  seen: Vec2[][]
  hidden: Vec2[][]
  centers: Vec2[][]
  /** Circles in the front view, other than the bore. */
  circles: { at: Vec2; radius: number }[]
  callout: { x: number; y: number; limits: string }
  /** Frames under the size callout, then frames that point at the wall of the bore. */
  onSize: PlacedFrame[]
  onSurface: PlacedFrame[]
  /** Locked frames, and sizes that stand by themselves. */
  locked: PlacedFrame[]
  notes: { name: string; x: number; y: number; words: string }[]
  /** Leaders, by the name of what they start from. They end on the part. */
  leads: Record<string, Vec2[]>
  datums: PlacedDatum[]
  basics: PlacedBasic[]
  sizes: PlacedSize[]
  /** The two ends of an edge that a frame applies between, and where to write that. */
  ends: { letter: string; at: Vec2; words: Vec2; end: boolean }[]
  between: { from: string; to: string; at: Vec2 } | undefined
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
const cylinder = (part: Part, id: string) => part.features.find((f): f is CylinderPattern => f.id === id && f.kind === 'cylinders')
const EDGE = 6

/** Whether the bore is measured from a boss around it, and not from the sides of a flat part. */
const hasBoss = (part: Part) => cylinder(part, 'boss') !== undefined

/** Finds the pieces that both kinds of sheet share, and sizes their frames. */
function start(part: Part, width: number, height: number) {
  const bore = part.features.find((f): f is CylinderPattern => f.kind === 'cylinders' && f.material === 'internal') ?? cylinder(part, 'boss')
  if (!bore || bore.centers.length !== 1) throw new Error(`${part.id} needs one bore or one boss to be drawn`)
  const text = width < 400 ? 15 : 16
  const shape = (control: Control) => frameShape(control, text)
  const line = Math.round(text * 1.65)
  const own = controlsOn(part, bore.id).map((control) => ({ control, shape: shape(control) }))
  const limits = `⌀${formatLimits(bore.size)}`
  const words = textWidth(limits, text + 1)
  const widest = Math.max(words, ...own.map((f) => f.shape.width))
  const locked = (feature: string | undefined, name: string) => {
    const control = part.controls.find((c) => c.target.feature === feature && c.characteristic === name)
    return control && { control, shape: shape(control) }
  }
  const letter = (feature: string | undefined) => part.datumFeatures.find((d) => d.feature === feature)?.letter
  return { bore, text, line, own, limits, words, widest, locked, letter, /** Room for the size and two frames, so that the views stay put while frames are added. A low sheet has no height to spare for that. */ block: text + 8 + Math.max(height < 400 ? 1 : 2, own.length) * line + 6 }
}
type Start = ReturnType<typeof start>

const at = (frame: { control: Control; shape: FrameShape } | undefined, x: number, y: number): PlacedFrame[] => (frame ? [{ ...frame, x, y }] : [])

/** The ways each leader can go, by the name of what it starts from. The best comes first. */
type Ways = Record<string, Vec2[][]>

/** On a narrow sheet the callout stands over the locked frames, and its leader has to come down past them. */
type Narrow = { /** The first place to the right of them. */ clear: number; front: Box; /** How wide the sheet is. */ width: number }

/** The player's size callout with its frames, and the ways their leaders can go down to the bore. `gap` is kept free under the size, for a datum. */
function ownBlock({ own, text, line, limits, words }: Start, x: number, y: number, bore: { at: Vec2; radius: number }, narrow: Narrow | undefined, gap = 0) {
  const callout = { x, y: y + text, limits }
  const under = callout.y + 8
  const onSize = own.filter((f) => f.control.target.attach === 'size').map((f, i) => ({ ...f, x, y: under + i * line }))
  const foot = onSize.length ? under + onSize.length * line : callout.y + 6
  /** Where a leader from here comes down on the bore: straight at its middle, or a few degrees further round. */
  const toward = (p: Vec2, turn = 0): Vec2 => {
    const angle = Math.atan2(p[1] - bore.at[1], p[0] - bore.at[0]) + (turn * Math.PI) / 180
    return [bore.at[0] + bore.radius * Math.cos(angle), bore.at[1] + bore.radius * Math.sin(angle)]
  }
  const surfaces = own.filter((f) => f.control.target.attach === 'surface')
  const [first] = surfaces
  const place = (sx: number, sy: number) => surfaces.map((f, i): PlacedFrame => ({ ...f, x: sx, y: sy + i * line }))
  const box: Box = { x, y: callout.y - text, width: words, height: text + 6 }

  if (!narrow) {
    const onSurface = place(x, foot + 6 + gap)
    const beside = (from: number, out: number, turn = 0): Vec2[] => [[x - 5, from], [x - out, from], toward([x - out, from], turn)]
    // A frame that points at the wall can also send its leader down from under it, to come in from the right.
    const under = foot + 6 + gap + surfaces.length * line
    const below = [0.15, 0.4, 0.65, 0.9].flatMap((share) => [0, 20, 40, 60, 80].map((turn): Vec2[] => {
      const from: Vec2 = [x + (first?.shape.width ?? 0) * share, under + 5]
      return [[from[0], under - 1], from, toward(from, turn)]
    }))
    const ways: Ways = { callout: [17, 10].flatMap((out) => [0, 25, 50, 75].map((turn) => beside(callout.y - text * 0.35, out, turn))), ...(first && { [first.control.id]: [beside(foot + 6 + gap + line / 2, 11), ...below] }) }
    return { block: { callout, onSize, onSurface }, ways, box }
  }
  // There is no room beside the size, so frames that point at the wall of the bore sit over the view, as they do on a plate.
  const { clear, front, width } = narrow
  const wide = Math.max(0, ...surfaces.map((f) => f.shape.width))
  const onSurface = place(Math.max(4, Math.min(width - wide - 4, front.x + front.width / 2 - wide / 2)), front.y + front.height - surfaces.length * line - 3)
  const down = Math.max(clear, Math.min(x + (onSize.at(-1)?.shape.width ?? words) - 12, bore.at[0]))
  const ways: Ways = {
    callout: [[[down, foot], [down, front.y - 4], toward([down, front.y - 4])]],
    ...(first && onSurface[0] && { [first.control.id]: [[[bore.at[0], onSurface[0].y], [bore.at[0], bore.at[1] + bore.radius]]] as Vec2[][] }),
  }
  return { block: { callout, onSize, onSurface }, ways, box }
}

/** From the end of a locked frame, or else down from under it, to the outline of a round part. */
function outlineWays({ x, y, shape }: PlacedFrame, end: number, line: number, center: Vec2, radius: number): Vec2[][] {
  const reach = (from: Vec2): Vec2 => {
    const far = Math.hypot(from[0] - center[0], from[1] - center[1]) || 1
    return [center[0] + ((from[0] - center[0]) / far) * radius, center[1] + ((from[1] - center[1]) / far) * radius]
  }
  const past: Vec2 = [end + 12, y + line + 4]
  const under = [0.5, 0.25, 0.12].map((share): Vec2 => [x + shape.width * share, y + line + 8])
  return [[[x + shape.width, y + line / 2], [end + 12, y + line / 2], past, reach(past)], ...under.map((from): Vec2[] => [[from[0], y + line - 1], from, reach(from)])]
}

const frameBoxes = (frames: readonly PlacedFrame[]): Record<string, Box> =>
  Object.fromEntries(frames.map((f) => [f.control.id, { x: f.x, y: f.y, width: f.shape.width, height: f.shape.height - 1 }]))
const lineBoxes = (notes: BoreLayout['notes'], sizes: readonly PlacedSize[], datums: readonly PlacedDatum[], text: number): Record<string, Box> => Object.fromEntries([
  ...notes.map((n) => [n.name, { x: n.x, y: n.y - text, width: textWidth(n.words, text + 1), height: text + 5 }] as const),
  ...sizes.map((z) => [z.name, sizeBox(z, text)] as const), ...datums.map((z) => [`datum ${z.letter}`, datumBox(z)] as const),
])
/** The callouts a leader has to stay clear of: all but the view itself, and the frames that had to go over it. */
const clearOf = (boxes: Record<string, Box>, onSurface: readonly PlacedFrame[], front: Box): Box[] => {
  const over = onSurface.filter((f) => f.y > front.y).map((f) => f.control.id)
  return Object.entries(boxes).flatMap(([name, b]) => (name === 'plate' || over.includes(name) ? [] : [b]))
}
const basicBox = ({ from, to, at: where, text: words, upright }: PlacedBasic, text: number): Box => {
  const width = words.length * text * 0.66 + 12
  const [x, y] = upright ? [where, (from[1] + to[1]) / 2] : [(from[0] + to[0]) / 2, where]
  return { x: x - width / 2, y: y - 13, width, height: 26 }
}
const box = ({ x, y, width, height }: Box): Vec2[] => [[x, y], [x + width, y], [x + width, y + height], [x, y + height], [x, y]]
const cross = ([x, y]: Vec2, reach: number): Vec2[][] => [[[x - reach, y], [x + reach, y]], [[x, y - reach], [x, y + reach]]]

/** Places the views of a part with one bore, and all its callouts, on a sheet of this size. */
export const layoutBore = (part: Part, width: number, height: number): BoreLayout =>
  (cylinder(part, 'plate') ? layoutBossPlate : hasBoss(part) ? layoutNozzle : layoutHousing)(part, width, height)

function layoutHousing(part: Part, width: number, height: number): BoreLayout {
  const s = start(part, width, height)
  const { bore, text, line, locked, letter } = s
  const edge = part.features.find((f): f is Edge => f.kind === 'edge')
  const [corner, , last] = edge?.stations ?? []
  const [first] = bore.centers
  if (!edge || !corner || !last || !first) throw new Error(`${part.id} needs an outline to be drawn`)
  const [across, up] = [corner[0], last[1]]
  const plane = (normal: 'x' | 'y' | 'z') => part.features.find((f) => f.kind === 'plane' && f.normal === normal)?.id
  const [end, long, face] = [plane('x'), plane('y'), plane('z')]
  const profile = locked(edge.id, 'profile-of-a-surface')
  const [endFrame, longFrame, flatness] = [locked(end, 'perpendicularity'), locked(long, 'perpendicularity'), locked(face, 'flatness')]
  const thick = part.thickness ? middle(part.thickness) : 14

  // The locked frames stand at the left. The player's stand beside them, or over them where the sheet is narrow.
  const profileEnd = EDGE + (profile?.shape.width ?? 0)
  const stacked = profileEnd + 36 + s.widest > width - EDGE
  const lockedTop = stacked ? EDGE + s.block + 2 : EDGE
  const least = Math.max(lockedTop + line + text + 14 + line + 14, EDGE + s.block + SIZE_ROW)
  const [LEFT, RIGHT, BOTTOM, BETWEEN] = [58, 50, 17 + line + DATUM_SIZE + 2, 56]
  const scale = Math.max(60 / Math.max(across, up), Math.min((height - least - BOTTOM) / up, (width - LEFT - BETWEEN - RIGHT) / (across + thick)))
  const [w, h] = [across * scale, up * scale]
  const spare: Vec2 = [Math.max(0, width - LEFT - BETWEEN - RIGHT - w - thick * scale), Math.max(0, height - least - BOTTOM - h)]
  const top = least + spare[1] * 0.5
  const between = BETWEEN + Math.min(60, spare[0] * 0.4)
  const front: Box = { x: LEFT + (spare[0] - (between - BETWEEN)) / 2, y: top, width: w, height: h }
  const side: Box = { x: front.x + w + between, y: top, width: thick * scale, height: h }
  const floor = top + h
  const center: Vec2 = [front.x + first[0] * scale, floor - first[1] * scale]
  const hole = { id: bore.id, at: center, radius: middle(bore.size) / 2 * scale, material: bore.material }

  const arrive = Math.max(front.x + 24, Math.min(front.x + w - 12, profileEnd + 14))
  // Well to the right of where the leader of the profile comes down, if there is room.
  const x = stacked ? Math.max(24, width - s.widest - EDGE) : Math.max(profileEnd + 36, Math.min(width - s.widest - EDGE, Math.max(center[0] + 24, arrive + 70)))
  const { block, ways, box: sizeWords } = ownBlock(s, x, EDGE, hole, stacked ? { clear: arrive + 10, front, width } : undefined)
  // Datum B hangs from the frame that squares its side, just past the end of the dimension under the view.
  const edgeX = front.x + w
  const hang = edgeX + 17
  const under = Math.max(center[0] + 8, hang + 16 - (longFrame?.shape.width ?? 0))
  const placed = {
    profile: at(profile, EDGE, lockedTop), end: at(endFrame, EDGE, top - 14 - line), long: at(longFrame, under, floor + 17),
    flatness: at(flatness, Math.max(hang + 18, Math.min(width - (flatness?.shape.width ?? 0) - EDGE, side.x + side.width / 2 - (flatness?.shape.width ?? 0) / 2)), floor + 46),
  }
  const [profiled, ended, longed, flat] = [placed.profile[0], placed.end[0], placed.long[0], placed.flatness[0]]
  const enter = top + Math.max(9, h * 0.12)
  const lead = Math.max(under + 8, Math.min(center[0] + 19, edgeX - 4))
  const flatLead = flat ? Math.max(flat.x + 12, flat.x + flat.shape.width - 10) : 0
  // Under the profile frame, past the words that go with it and past the frame on the end.
  const inner = Math.max(EDGE + 68, EDGE + (endFrame?.shape.width ?? 0) + 12, front.x + 10)
  Object.assign(ways, {
    ...(profiled && { [profiled.control.id]: [[[profileEnd, lockedTop + line / 2], [arrive, lockedTop + line / 2], [arrive, top]], [[profileEnd, lockedTop + line / 2], [arrive - 7, lockedTop + line / 2], [arrive - 7, top]], [[inner, lockedTop + line - 1], [inner, top]]] }),
    ...(ended && { [ended.control.id]: [[[EDGE + 13, ended.y + line], [EDGE + 13, enter], [front.x, enter]]] }),
    ...(longed && { [longed.control.id]: [[[lead, longed.y], [lead, floor]]] }),
    ...(flat && { [flat.control.id]: [[[flatLead, flat.y], [flatLead, floor + 8], [side.x + side.width, floor - 14]]] }),
  } satisfies Ways)

  const datums = [
    { letter: letter(long), at: [hang, floor + 17 + (longFrame?.shape.height ?? line) - 1] as Vec2, toward: 'down' as const },
    { letter: letter(end), at: [front.x, top + Math.max(enter - top + 15, h * 0.3)] as Vec2, toward: 'left' as const },
    { letter: letter(face), at: [side.x + side.width, top + h / 2] as Vec2, toward: 'right' as const },
  ].flatMap((d): PlacedDatum[] => (d.letter ? [{ ...d, letter: d.letter }] : []))

  const basics: PlacedBasic[] = [
    { name: 'across bore', from: [front.x, floor], to: [center[0], center[1] + hole.radius + 6], at: floor + 24, text: formatMm(first[0]), upright: false },
    { name: 'up bore', from: [center[0] - hole.radius - 6, center[1]], to: [front.x, floor], at: front.x - (h < 76 ? 62 : 28), text: formatMm(first[1]), upright: true },
    { name: 'width', from: [front.x, floor], to: [front.x + w, floor], at: floor + 57, text: formatMm(across), upright: false },
    { name: 'height', from: [front.x + w, top], to: [front.x + w, floor], at: front.x + w + between * 0.5, text: formatMm(up), upright: true },
  ]
  const sizes = sizeRow(top, text, part.thickness ? [{ name: 'thickness', from: side.x, to: side.x + side.width, limits: part.thickness }] : [], Math.max(front.x + w + 8, 0), width - 4)
  const [d, e] = edge.between ?? []
  const lockedFrames = Object.values(placed).flat()
  const boxes: Record<string, Box> = {
    plate: front, callout: sizeWords,
    ...frameBoxes([...block.onSize, ...block.onSurface, ...lockedFrames]),
    ...Object.fromEntries([...basics.map((b) => [b.name, basicBox(b, text)] as const), ...sizes.map((z) => [z.name, sizeBox(z, text)] as const), ...datums.map((z) => [`datum ${z.letter}`, datumBox(z)] as const)]),
    ...(d && e && { [`end ${d}`]: { x: front.x + w + 6, y: floor + 1, width: 12, height: text - 2 }, [`end ${e}`]: { x: front.x - 20, y: top - 9, width: 12, height: text - 2 } }),
    ...(profiled && d && e && { note: { x: EDGE + 2, y: lockedTop + line + 4, width: 56, height: text + 3 } }),
  }
  const half = hole.radius
  return {
    text, scale, front, side, bore: hole, ...block, locked: lockedFrames, notes: [], leads: chooseLeads(ways, clearOf(boxes, block.onSurface, front)), datums, basics, sizes, boxes, circles: [],
    seen: [box(front), box(side)],
    hidden: [-half, half].map((by): Vec2[] => [[side.x, center[1] + by], [side.x + side.width, center[1] + by]]),
    centers: [...cross(center, half + 9), [[side.x - 9, center[1]], [side.x + side.width + 9, center[1]]]],
    ends: d && e ? [{ letter: d, at: [front.x + w, floor], words: [front.x + w + 7, floor + text - 2], end: false }, { letter: e, at: [front.x, top], words: [front.x - 8, top + 5], end: true }] : [],
    between: profiled && d && e ? { from: d, to: e, at: [EDGE + 2, lockedTop + line + text + 4] } : undefined,
  }
}

function layoutNozzle(part: Part, width: number, height: number): BoreLayout {
  const s = start(part, width, height)
  const { bore, text, line, locked, letter } = s
  const [boss, flange] = [cylinder(part, 'boss'), cylinder(part, 'flange')]
  const face = part.features.find((f) => f.kind === 'plane')?.id
  if (!boss?.height || !flange || !part.thickness) throw new Error(`${part.id} needs a boss on a flange to be drawn`)
  const [round, tall, thick] = [middle(flange.size), middle(boss.height), middle(part.thickness)]
  const [flangeFrame, square] = [locked(flange.id, 'position'), locked(face, 'perpendicularity')]
  const flangeWords = `⌀${formatAbout(flange.size)}`
  const bossWords = `⌀${formatLimits(boss.size)}`

  const flangeEnd = EDGE + Math.max(textWidth(flangeWords, text + 1), flangeFrame?.shape.width ?? 0)
  const stacked = flangeEnd + 40 + s.widest > width - EDGE
  const lockedTop = stacked ? EDGE + s.block + 2 : EDGE
  const least = Math.max(lockedTop + text + 8 + line + 12, EDGE + s.block + SIZE_ROW)
  const [LEFT, RIGHT, BOTTOM, BETWEEN] = [14, 16, 28 + DATUM_SIZE + 14, 34]
  const scale = Math.max(60 / round, Math.min((height - least - BOTTOM) / round, (width - LEFT - BETWEEN - RIGHT) / (round + tall + thick)))
  const size = round * scale
  const spare: Vec2 = [Math.max(0, width - LEFT - BETWEEN - RIGHT - size - (tall + thick) * scale), Math.max(0, height - least - BOTTOM - size)]
  const top = least + spare[1] * 0.5
  const between = BETWEEN + spare[0] * 0.3
  const front: Box = { x: LEFT + spare[0] * 0.35, y: top, width: size, height: size }
  const side: Box = { x: front.x + size + between, y: top, width: (tall + thick) * scale, height: size }
  const [floor, axis, shoulder] = [top + size, top + size / 2, side.x + tall * scale]
  const center: Vec2 = [front.x + size / 2, axis]
  const hole = { id: bore.id, at: center, radius: middle(bore.size) / 2 * scale, material: bore.material }
  const bossRadius = middle(boss.size) / 2 * scale

  const x = stacked ? Math.max(24, width - s.widest - EDGE) : Math.max(flangeEnd + 40, Math.min(width - s.widest - EDGE, center[0] + 40))
  const { block, ways, box: sizeWords } = ownBlock(s, x, EDGE, hole, stacked ? { clear: flangeEnd + 24, front, width } : undefined)
  const on = (radius: number, degrees: number): Vec2 => [center[0] + radius * Math.cos((degrees * Math.PI) / 180), center[1] - radius * Math.sin((degrees * Math.PI) / 180)]
  const flanged = at(flangeFrame, EDGE, lockedTop + text + 8)
  const squared = at(square, Math.max(front.x + size + 8, Math.min(width - (square?.shape.width ?? 0) - EDGE, shoulder - (square?.shape.width ?? 0) / 2)), floor + 22)
  const bossAt: Vec2 = [Math.max(24, center[0] - 20), floor + 14 + text]
  const [f, q] = [flanged[0], squared[0]]
  const lockedFrames = [...flanged, ...squared]
  Object.assign(ways, {
    ...(f && { [f.control.id]: outlineWays(f, flangeEnd, line, center, size / 2) }),
    ...(q && { [q.control.id]: [[[q.x + 14, q.y], [q.x + 14, floor + 8], [shoulder, floor - 12]]] }),
    boss: [[[bossAt[0] - 5, bossAt[1] - text * 0.35], [bossAt[0] - 17, bossAt[1] - text * 0.35], on(bossRadius, 238)]],
  } satisfies Ways)
  const datums = [
    { letter: letter(boss.id), at: [bossAt[0] + 40, bossAt[1] + 7] as Vec2, toward: 'down' as const },
    { letter: letter(face), at: [shoulder, top + Math.max(14, (size / 2 - bossRadius) / 2)] as Vec2, toward: 'left' as const },
  ].flatMap((d): PlacedDatum[] => (d.letter ? [{ ...d, letter: d.letter }] : []))
  const sizes = sizeRow(top, text, [{ name: 'boss height', from: side.x, to: shoulder, limits: boss.height }, { name: 'flange thickness', from: shoulder, to: side.x + side.width, limits: part.thickness }], 4, width - 4)
  const notes = [{ name: 'flange', x: EDGE, y: lockedTop + text, words: flangeWords }, { name: 'boss', x: bossAt[0], y: bossAt[1], words: bossWords }]
  const across = (radius: number, x0: number, x1: number): Vec2[][] => [-radius, radius].map((by) => [[x0, axis + by], [x1, axis + by]])
  const boxes: Record<string, Box> = {
    plate: front, callout: sizeWords, ...frameBoxes([...block.onSize, ...block.onSurface, ...lockedFrames]), ...lineBoxes(notes, sizes, datums, text),
  }
  return {
    text, scale, front, side, bore: hole, ...block, locked: lockedFrames, notes, leads: chooseLeads(ways, clearOf(boxes, block.onSurface, front)), datums, basics: [], sizes, ends: [], between: undefined, boxes,
    circles: [{ at: center, radius: size / 2 }, { at: center, radius: bossRadius }],
    seen: [box({ x: shoulder, y: top, width: thick * scale, height: size }), [[shoulder, axis - bossRadius], [side.x, axis - bossRadius], [side.x, axis + bossRadius], [shoulder, axis + bossRadius]]],
    hidden: across(hole.radius, side.x, side.x + side.width),
    centers: [...cross(center, size / 2 + 8), [[side.x - 8, axis], [side.x + side.width + 8, axis]]],
  }
}

/** A round plate from above, with its boss in the middle, and from the side. The player's callouts belong to the boss. */
function layoutBossPlate(part: Part, width: number, height: number): BoreLayout {
  const s = start(part, width, height)
  const { bore: boss, text, line, locked, letter } = s
  const plate = cylinder(part, 'plate')
  const face = part.features.find((f) => f.kind === 'plane')?.id
  if (!boss.height || !plate || !part.thickness) throw new Error(`${part.id} needs a boss on a round plate to be drawn`)
  const [round, tall, thick] = [middle(plate.size), middle(boss.height), middle(part.thickness)]
  const [placed, flatness] = [locked(plate.id, 'position'), locked(face, 'flatness')]
  const words = `⌀${formatAbout(plate.size)}`

  // Datum B hangs from the last of the player's frames, so their block is that much taller.
  const pointed = s.own.some((f) => f.control.target.attach === 'surface')
  const block = s.block + DATUM_SIZE + (pointed ? 6 : 0)
  const plateEnd = EDGE + Math.max(textWidth(words, text + 1), placed?.shape.width ?? 0)
  const stacked = plateEnd + 40 + s.widest > width - EDGE
  const lockedTop = stacked ? EDGE + block + 2 : EDGE
  const least = Math.max(lockedTop + text + 8 + line + 12, EDGE + block + (pointed && !stacked ? SIZE_ROW - 8 : 4))
  const [LEFT, RIGHT, BOTTOM, BETWEEN] = [14, 16, 22 + line + 6, 34]
  const scale = Math.max(44 / round, Math.min((height - least - BOTTOM) / round, (width - LEFT - BETWEEN - RIGHT) / (round + tall + thick)))
  const size = round * scale
  const spare: Vec2 = [Math.max(0, width - LEFT - BETWEEN - RIGHT - size - (tall + thick) * scale), Math.max(0, height - least - BOTTOM - size)]
  const top = least + spare[1] * 0.5
  const between = BETWEEN + spare[0] * 0.3
  const front: Box = { x: LEFT + spare[0] * 0.35, y: top, width: size, height: size }
  const side: Box = { x: front.x + size + between, y: top, width: (tall + thick) * scale, height: size }
  const [floor, axis, shoulder, end] = [top + size, top + size / 2, side.x + tall * scale, side.x + side.width]
  const center: Vec2 = [front.x + size / 2, axis]
  const radius = middle(boss.size) / 2 * scale
  const shown = { id: boss.id, at: center, radius, material: boss.material }

  const x = stacked ? Math.max(24, width - s.widest - EDGE) : Math.max(plateEnd + 40, Math.min(width - s.widest - EDGE, center[0] + 40))
  // Datum B sits under the size, so frames that point at the boss itself start further down.
  const { block: own, ways, box: sizeWords } = ownBlock(s, x, EDGE, shown, stacked ? { clear: Math.max(plateEnd + 24, x + 38), front, width } : undefined, DATUM_SIZE)
  const last = own.onSize.at(-1)
  const hang = last ? last.y + last.shape.height - 1 : own.callout.y + 7
  const plated = at(placed, EDGE, lockedTop + text + 8)
  // Datum A is the face around the boss, so its frame points there from the side of the boss.
  const flat = at(flatness, Math.max(front.x + size * 0.6, Math.min(width - (flatness?.shape.width ?? 0) - EDGE, shoulder - (flatness?.shape.width ?? 0) / 2)), Math.min(floor + 20, height - line - 1))
  const [p, q] = [plated[0], flat[0]]
  const flatLead = q ? Math.max(q.x + 10, Math.min(q.x + q.shape.width - 12, shoulder - 16)) : 0
  Object.assign(ways, {
    ...(p && { [p.control.id]: outlineWays(p, plateEnd, line, center, size / 2) }),
    ...(q && { [q.control.id]: [[[flatLead, q.y], [flatLead, Math.min(floor + 6, q.y - 4)], [shoulder, floor - 12]]] }),
  } satisfies Ways)
  const lockedFrames = [...plated, ...flat]
  const datums = [
    { letter: letter(boss.id), at: [own.callout.x + 17, hang] as Vec2, toward: 'down' as const },
    { letter: letter(face), at: [shoulder, top + Math.max(14, (size / 2 - radius) / 2)] as Vec2, toward: 'left' as const },
  ].flatMap((d): PlacedDatum[] => (d.letter ? [{ ...d, letter: d.letter }] : []))
  const sizes = sizeRow(top, text, [{ name: 'boss height', from: side.x, to: shoulder, limits: boss.height }, { name: 'plate thickness', from: shoulder, to: end, limits: part.thickness }], 4, width - 4)
  const notes = [{ name: 'plate size', x: EDGE, y: lockedTop + text, words }]
  const boxes: Record<string, Box> = { plate: front, callout: sizeWords, ...frameBoxes([...own.onSize, ...own.onSurface, ...lockedFrames]), ...lineBoxes(notes, sizes, datums, text) }
  return {
    text, scale, front, side, bore: shown, ...own, locked: lockedFrames, notes, leads: chooseLeads(ways, clearOf(boxes, own.onSurface, front)), datums, basics: [], sizes, ends: [], between: undefined, hidden: [], boxes,
    circles: [{ at: center, radius: size / 2 }],
    seen: [box({ x: shoulder, y: top, width: thick * scale, height: size }), [[shoulder, axis - radius], [side.x, axis - radius], [side.x, axis + radius], [shoulder, axis + radius]]],
    centers: [...cross(center, size / 2 + 8), [[side.x - 8, axis], [end + 8, axis]]],
  }
}
