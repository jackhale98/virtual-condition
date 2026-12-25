import { type Control, controlsOn, type Part, type SizeLimits, type Vec2 } from '../engine'
import { ENDS, FRONT, REAR, type SkinBody, skinAt, skinOf } from '../parts/skins'
import { frameShape } from './cells'
import { formatLimits, formatMm } from './format'
import { textWidth, wavy } from './glyphs'
import { hatched } from './half-layout'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame } from './layout'
import { type GeneralNote, generalNote, generalProfile } from './note'

export type Basic = { name: string; from: Vec2; to: Vec2; at: number; text: string }
/** One stretch of the skin, with whatever is on it. */
export type Stretch = { feature: string; line: Vec2[]; frames: PlacedFrame[]; lead: Vec2[]; between?: { from: string; to: string; at: Vec2 } | undefined }
/** Everything on the sheet of a panel, or of the skin around the opening for it, in pixels. */
export type SkinLayout = {
  /** The size it was laid out at. A sheet too small for all of it is laid out larger, and then drawn smaller. */
  width: number
  height: number
  text: number
  scale: number
  /** What is seen of it along the wing: the panel from its side, or the skin cut across the opening. */
  sides: Vec2[][]
  hatch: [Vec2, Vec2][]
  /** The same from below or above: what is there, and what is open in it. */
  plan: { outline: Vec2[]; open: Box | undefined; ledge: Box | undefined }
  holes: { at: Vec2; radius: number }[]
  stretches: Stretch[]
  letters: { letter: string; dot: Vec2; at: Vec2; anchor: 'start' | 'middle' | 'end' }[]
  /** On a low sheet the view along the wing stands beside the other one, with arrows that say from where it is seen. */
  seenFrom?: { arrows: [Vec2, Vec2][]; letters: Vec2[]; title: { text: string; at: Vec2 } } | undefined
  /** Where the two stretches meet. */
  meet: [Vec2, Vec2] | undefined
  basics: Basic[]
  round: { box: Box; text: string; lead: Vec2[] }
  /** How wide it is along the wing. */
  wide: { text: string; at: Vec2; line: Vec2[]; ends: [Vec2, Vec2]; from: [Vec2, Vec2][] }
  /** The locked frames on the faces that it is held by. */
  faces: { placed: PlacedFrame; lead: Vec2[] }[]
  datums: PlacedDatum[]
  note: GeneralNote
  leads: Record<string, Vec2[]>
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const [TEXT, ROW, EDGE, APART] = [16, 26, 8, 14]
/** What a frame of the player usually needs, kept free so that nothing moves when it is changed. */
const USUAL: Control = { id: '', characteristic: 'profile-of-a-surface', target: { feature: '', attach: 'surface' }, composite: false, segments: [{ value: 1, unequal: 0.3, diameter: false, datums: ['A', 'B', 'C'].map((letter) => ({ letter })) }] }
/** How much of the wing is drawn around the opening before it is broken off, and how far the landing reaches in under the panel, in mm. */
const [AROUND, BESIDE, LEDGE] = [30, 14, 18]

type Framed = { control: Control; shape: ReturnType<typeof frameShape> }
type Sheet = Pick<SkinLayout, 'datums' | 'boxes' | 'faces'> & { framed: (feature: string) => Framed[]; put: (list: readonly Framed[], at: Vec2) => PlacedFrame[]; hold: (feature: string, at: Vec2, lead: (frame: PlacedFrame) => Vec2[]) => PlacedFrame | undefined; mark: (feature: string, at: Vec2, toward: PlacedDatum['toward']) => void }

/** Places both views of a piece of skin, and all its callouts, on a sheet of this size. */
export function layoutSkin(part: Part, width: number, height: number): SkinLayout {
  const body = skinOf(part)
  if (!body) throw new Error(`${part.id} is not a piece of skin`)
  for (let zoom = 1; zoom > 0.1; zoom *= 0.95) {
    const made = (body.kind === 'panel' ? layoutPanel : layoutOpening)(part, body, width / zoom, height / zoom)
    if (made) return made
  }
  throw new Error(`There is no room for the drawing of ${part.id} on a sheet of ${width} × ${height}`)
}

function sheetFor(part: Part): Sheet {
  const [boxes, datums, faces]: [Record<string, Box>, PlacedDatum[], SkinLayout['faces']] = [{}, [], []]
  const framed = (feature: string) => controlsOn(part, feature).map((control): Framed => ({ control, shape: frameShape(control, TEXT) }))
  const put = (list: readonly Framed[], at: Vec2) => list.map((f, i): PlacedFrame => {
    const placed = { ...f, x: at[0], y: at[1] + i * ROW }
    boxes[f.control.id] = { x: placed.x, y: placed.y, width: f.shape.width, height: f.shape.height - 1 }
    return placed
  })
  const mark: Sheet['mark'] = (feature, at, toward) => {
    const letter = part.datumFeatures.find((d) => d.feature === feature)?.letter
    if (!letter) return
    const datum: PlacedDatum = { letter, at, toward }
    datums.push(datum)
    boxes[`datum ${letter}`] = datumBox(datum)
  }
  const hold: Sheet['hold'] = (feature, at, lead) => {
    const [placed] = put(framed(feature).slice(0, 1), at)
    if (placed) faces.push({ placed, lead: lead(placed) })
    return placed
  }
  return { boxes, datums, faces, framed, put, mark, hold }
}

const middleOf = ({ min, max }: SizeLimits) => (min + max) / 2
const basicBox = ({ from, to, at, text }: Basic): Box => { const w = text.length * TEXT * 0.66 + 12; return { x: (from[0] + to[0]) / 2 - w / 2, y: at - 13, width: w, height: 26 } }
/** The true surface between two places along it. */
const surface = (body: SkinBody, from: number, to: number): Vec2[] => Array.from({ length: 21 }, (_, i): Vec2 => { const x = from + ((to - from) * i) / 20; return [x, skinAt(body.shape, x)] })

function layoutPanel(part: Part, body: SkinBody, width: number, height: number): SkinLayout | undefined {
  const { shape, wide } = body
  const sheet = sheetFor(part)
  const { boxes, datums, faces, framed, put, mark, hold } = sheet
  const deep = middleOf(wide)
  const [first, last] = [FRONT, REAR].map(framed) as [Framed[], Framed[]]
  const remark = generalNote(generalProfile(body.general, ...part.seating), TEXT, 'narrow')
  const wideText = formatLimits(wide)

  const usual = frameShape(USUAL, TEXT).width
  const roomy = Math.ceil(Math.max(usual, ...[...first, ...last].map((f) => f.shape.width)) / 12) * 12
  // Above the panel are the player's frames, and between its two views the callouts of the landing and the front edge.
  const [LEFT, RIGHT, ABOVE, BETWEEN, BELOW] = [54, 40, EDGE + ROW * Math.max(1, first.length, last.length) + 52, 90, 84]
  const tall = shape.crest[1] + deep
  /** One view under the other, with the note beside the lower one, or under it where the sheet is narrow. */
  const stacked = () => {
    const [flat, long] = [height - ABOVE - BETWEEN - BELOW, width - LEFT - RIGHT]
    const [beside, under] = [Math.min(flat / tall, (long - remark.width - APART) / shape.long), Math.min((flat - remark.height) / tall, long / shape.long)]
    const scale = Math.min(Math.max(beside, under), 3.4)
    if (scale < 1.3) return undefined
    const noteBeside = beside >= under
    const spareX = Math.max(0, long - shape.long * scale - (noteBeside ? remark.width + APART : 0))
    const spareY = Math.max(0, flat - tall * scale - (noteBeside ? 0 : remark.height))
    const [x0, top] = [LEFT + spareX * 0.4, ABOVE + spareY * 0.5]
    const planTop = top + shape.crest[1] * scale + BETWEEN
    const [beam, floor] = [x0 + shape.long * scale + 22, planTop + deep * scale]
    const note: Vec2 = noteBeside ? [Math.min(width - EDGE - remark.width, beam + APART + 8), Math.min(floor - remark.height, planTop + 18)] : [x0, floor + BELOW]
    return { scale, x0, px0: x0, top, planTop, room: width, note }
  }
  /** On a low sheet the view along the wing stands to the left of the other one, and what holds the front edge is under it. */
  const sideBySide = () => {
    const [OVER, FROM, WIDE] = [EDGE + TEXT + 14, 44, textWidth(wideText, TEXT) / 2 + 22 + EDGE]
    const room = (scale: number) => Math.max(2 * roomy + APART + 2 * EDGE, LEFT + shape.long * scale + RIGHT)
    let scale = 2.6
    const fits = () => room(scale) + FROM + shape.long * scale + WIDE <= width && Math.max(OVER + deep * scale + BELOW, ABOVE + shape.crest[1] * scale + 56 + remark.height) <= height
    while (scale >= 1 && !fits()) scale -= 0.02
    if (scale < 1) return undefined
    const spareX = width - room(scale) - FROM - shape.long * scale - WIDE
    const spareY = height - OVER - deep * scale - BELOW
    const [planTop, wideRoom] = [OVER + spareY * 0.5, room(scale) + spareX * 0.3]
    const top = ABOVE + Math.max(0, height - ABOVE - shape.crest[1] * scale - 56 - remark.height) * 0.35
    return { scale, x0: (wideRoom - shape.long * scale) / 2, px0: wideRoom + FROM + spareX * 0.2, top, planTop, room: wideRoom, note: [EDGE + 2, height - EDGE - remark.height] as Vec2 }
  }
  const low = width / height > 1.5
  const placed = low ? sideBySide() : stacked()
  if (!placed) return undefined
  const { scale, x0, px0, top, planTop, room } = placed
  const w = shape.long * scale
  const landing = top + shape.crest[1] * scale
  const seen = ([x, y]: Vec2): Vec2 => [x0 + x * scale, landing - y * scale]
  const floor = planTop + deep * scale
  const [right, meets, planRight] = [x0 + w, x0 + shape.meets * scale, px0 + w]

  // ---- the two stretches ----
  const [mid1, mid2] = [(x0 + meets) / 2, (meets + right) / 2]
  const at2 = Math.min(room - EDGE - roomy, Math.max(EDGE + roomy + APART, mid2 - roomy * 0.5))
  const at1 = Math.max(EDGE, Math.min(at2 - APART - roomy, mid1 - roomy * 0.5))
  if (at1 + roomy + APART > at2 + 0.5) return undefined
  const y0 = top - ABOVE + EDGE
  const foot = y0 + ROW * Math.max(1, first.length, last.length)
  const stretch = (feature: 'front' | 'rear', list: readonly Framed[], x: number, middle: number, from: number, to: number): Stretch => {
    const frames = put(list, [x, foot - ROW * Math.max(1, list.length)])
    const [a, b] = ENDS[feature]
    const drop = Math.max(x + 68, Math.min(x + roomy - 12, middle))
    boxes[`callout ${feature}`] = { x: seen([from, 0])[0], y: seen([0, skinAt(shape, from)])[1] - 6, width: (to - from) * scale, height: 14 }
    if (frames.length) boxes[`between ${feature}`] = { x: x + 2, y: foot + 3, width: 56, height: TEXT + 4 }
    return {
      feature, frames, line: surface(body, from, to).map(seen), between: frames.length ? { from: a, to: b, at: [x + 2, foot + TEXT + 3] } : undefined,
      lead: [[drop, foot], [drop, seen([0, skinAt(shape, (drop - x0) / scale)])[1]]],
    }
  }
  const stretches = [stretch(FRONT, first, at1, mid1, 0, shape.meets), stretch(REAR, last, at2, mid2, shape.meets, shape.long)]
  const drop = stretches[1]?.lead[0]?.[0] ?? mid2
  const roundText = `R${formatMm(shape.radius)}`
  const roundWide = roundText.length * TEXT * 0.62 + 12
  // Beside the leader of the rear stretch, on the side where there is more room.
  const roundAt = Math.min(right - 8, room - EDGE - roundWide / 2, drop + APART + 10 + roundWide / 2)
  if (roundAt - drop < 24) return undefined
  const round: SkinLayout['round'] = { text: roundText, box: { x: roundAt - roundWide / 2, y: foot + 5, width: roundWide, height: 26 }, lead: [[roundAt, foot + 31], [roundAt, seen([0, skinAt(shape, (roundAt - x0) / scale)])[1]]] }
  if (round.box.x < drop + 6) return undefined
  boxes.radius = round.box
  const [J, K] = ENDS.front
  const L = ENDS.rear[1]
  const [pj, pk, pl] = [0, shape.meets, shape.long].map((x) => seen([x, skinAt(shape, x)])) as [Vec2, Vec2, Vec2]
  const letters: SkinLayout['letters'] = [
    { letter: J, dot: pj, at: [pj[0] - 7, pj[1] + 2], anchor: 'end' }, { letter: K, dot: pk, at: [pk[0], pk[1] - 7], anchor: 'middle' }, { letter: L, dot: pl, at: [pl[0] + 7, pl[1] + 2], anchor: 'start' },
  ]
  for (const { letter, at: [x, y], anchor } of letters) boxes[`letter ${letter}`] = { x: x - (anchor === 'end' ? 11 : anchor === 'middle' ? 5.5 : 0), y: y - 12, width: 11, height: 13 }

  // ---- what holds it ----
  mark('landing', [meets + 30, landing], 'down')
  hold('landing', [meets + 58, landing + 17], ({ x, y }) => [[x + 20, y], [x + 20, landing]])
  mark('front-edge', [px0, planTop + deep * scale * (low ? 0.3 : 0.62)], 'left')
  const [onFront] = framed('front-edge')
  if (low) hold('front-edge', [px0 - 26 - (onFront?.shape.width ?? 0), Math.max(landing + 62, planTop + deep * scale * 0.6)], ({ x, y, shape: s }) => [[x + s.width, y + s.height / 2], [px0, y + s.height / 2]])
  else hold('front-edge', [EDGE, planTop - ROW - 10], ({ x, y, shape: s }) => { const [turn, level] = [Math.min(x + 13, x0 - 24), planTop + deep * scale * 0.22]; return [[turn, y + s.height], [turn, level], [x0, level]] })
  mark('side', [px0 + 22, floor], 'down')
  hold('side', [px0 + 47, floor + 17], ({ x, y }) => [[x + 22, y], [x + 22, floor]])
  // Not a letter that anything on the panel already has.
  const M = 'M'
  const seenFrom: SkinLayout['seenFrom'] = low ? {
    arrows: [px0 - 16, planRight + 16].map((x): [Vec2, Vec2] => [[x, floor + 32], [x, floor + 8]]), letters: [px0 - 16, planRight + 16].map((x): Vec2 => [x, floor + 32 + TEXT]),
    title: { text: `VIEW ${M}-${M}`, at: [(x0 + right) / 2, landing + 42 + TEXT + 4] },
  } : undefined
  if (seenFrom) {
    seenFrom.letters.forEach(([x, y], i) => { boxes[`from ${i}`] = { x: x - 7, y: y - TEXT, width: 14, height: TEXT + 2 } })
    const { text, at: [x, y] } = seenFrom.title
    const wide_ = textWidth(text, TEXT)
    boxes.title = { x: x - wide_ / 2, y: y - TEXT, width: wide_, height: TEXT + 4 }
  }

  // ---- its sizes ----
  const basics: Basic[] = [
    { name: 'to the meeting', from: [x0, landing], to: [meets, landing], at: landing + 27, text: formatMm(shape.meets) },
    { name: 'length', from: [px0, floor], to: [planRight, floor], at: floor + 65, text: formatMm(shape.long) },
  ]
  for (const b of basics) boxes[b.name] = basicBox(b)
  const beam = planRight + 22
  const wideWide = textWidth(wideText, TEXT)
  const words = Math.min(width - EDGE - wideWide / 2, beam)
  const across: SkinLayout['wide'] = { text: wideText, at: [words, planTop - 14], ends: [[beam, planTop], [beam, floor]], line: [[beam, planTop - 9], [beam, floor]], from: [[[planRight, planTop], [beam + 5, planTop]], [[planRight, floor], [beam + 5, floor]]] }
  boxes.wide = { x: words - wideWide / 2, y: planTop - 14 - TEXT, width: wideWide, height: TEXT + 4 }

  const { note, box } = remark.at(...placed.note)
  boxes.note = { ...box, height: 2 * note.row + 4 }
  if (note.frame) boxes[note.frame.control.id] = { x: note.frame.x, y: note.frame.y, width: note.frame.shape.width, height: note.frame.shape.height - 1 }
  const plan = { x: px0, y: planTop, width: w, height: deep * scale }
  boxes.panel = { x: x0, y: top, width: w, height: landing - top }
  boxes.plan = plan
  return {
    width, height, text: TEXT, scale, stretches, letters, basics, round, wide: across, faces, datums, note, boxes, seenFrom,
    sides: [[...surface(body, 0, shape.long).map(seen), seen([shape.long, 0]), seen([0, 0])]], hatch: [],
    meet: [pk, [meets, landing]],
    plan: { outline: [[px0, planTop], [planRight, planTop], [planRight, floor], [px0, floor]], open: undefined, ledge: undefined },
    holes: shape.holes.at.map(([x, z]) => ({ at: [px0 + x * scale, floor - z * scale] as Vec2, radius: Math.max(3, (shape.holes.size / 2) * scale) })),
    leads: Object.fromEntries([...stretches.filter((s) => s.frames.length).map((s) => [`surface ${s.feature}`, s.lead] as const), ['radius', round.lead], ...faces.map((f) => [f.placed.control.id, f.lead] as const)]),
  }
}

/** The skin around the opening: from above, and cut across the opening below that. Between them are the frames on the skin. */
function layoutOpening(part: Part, body: SkinBody, width: number, height: number): SkinLayout | undefined {
  if (body.kind !== 'opening') return undefined
  const { shape, wide, gap } = body
  const { boxes, datums, faces, framed, put, mark, hold } = sheetFor(part)
  const [deep, end] = [middleOf(wide), shape.long + gap]
  const [first, last] = [FRONT, REAR].map(framed) as [Framed[], Framed[]]
  const remark = generalNote(generalProfile(body.general, ...part.seating), TEXT, 'narrow')
  const wideText = formatLimits(wide)
  const wideWide = textWidth(wideText, TEXT)

  const [low, high] = [-AROUND, end + AROUND]
  // The skin is about this thick, under its lowest and highest surface.
  const under = (x: number) => (x <= LEDGE ? Math.min(-6, skinAt(shape, x) - 9) : x >= shape.long - LEDGE ? Math.min(-6, skinAt(shape, x) - 9) : 0)
  const sectionTall = shape.crest[1] - under(high)
  const [ABOVE, BETWEEN] = [EDGE + 40, 24 + ROW + 34]
  const beside = Math.max(remark.width, wideWide)
  const scale = Math.min((height - ABOVE - BETWEEN - EDGE) / (deep + 2 * BESIDE + sectionTall), (width - 2 * EDGE - 34 - beside) / (high - low), 3)
  if (scale < 0.9) return undefined
  const spareX = Math.max(0, width - 2 * EDGE - 34 - beside - (high - low) * scale)
  const spareY = Math.max(0, height - ABOVE - BETWEEN - EDGE - (deep + 2 * BESIDE + sectionTall) * scale)
  const left = EDGE + spareX * 0.4
  const x0 = left - low * scale
  const over = ABOVE + spareY * 0.5
  const [planTop, planFoot] = [over + BESIDE * scale, over + (BESIDE + deep) * scale]
  const bottom = planFoot + BESIDE * scale
  const landing = bottom + BETWEEN + shape.crest[1] * scale
  const seen = ([x, y]: Vec2): Vec2 => [x0 + x * scale, landing - y * scale]
  const [front, rear] = [x0, x0 + end * scale]
  const open: Box = { x: front, y: planTop, width: rear - front, height: planFoot - planTop }
  const by = LEDGE * scale
  const ledge: Box = { x: open.x + by, y: open.y + by, width: open.width - 2 * by, height: open.height - 2 * by }

  // ---- inside the opening, where the drawing is empty: what holds the panel ----
  const [onFront, onSide] = [framed('front-edge')[0], framed('side')[0]]
  const tall = ROW + DATUM_SIZE
  if (!onFront || !onSide || ledge.width < Math.max(onFront.shape.width, onSide.shape.width) + 40 || ledge.height < 2 * tall + 22) return undefined
  const b = hold('front-edge', [ledge.x + 30, ledge.y + 8], ({ x, y, shape: s }) => [[x, y + s.height / 2], [open.x, y + s.height / 2]])
  if (b) mark('front-edge', [b.x + b.shape.width - 22, b.y + b.shape.height], 'down')
  // The leader goes down between two screw holes, not through one.
  const clear = (x: number) => Math.min(...shape.holes.at.map(([h]) => Math.abs(x0 + h * scale - x)))
  const c = hold('side', [ledge.x + ledge.width - onSide.shape.width - 12, ledge.y + ledge.height - tall - 6], ({ x, y, shape: s }) => { const at = clear(x + 20) > clear(x + 44) ? x + 20 : x + 44; return [[at, y + s.height], [at, planFoot]] })
  if (c) mark('side', [c.x + c.shape.width - 22, c.y + c.shape.height], 'down')

  // ---- the frames on the skin, and the one on the landing between them ----
  const row = bottom + 24
  const [onLanding] = framed('landing')
  const [w1, w2] = [first, last].map((l) => Math.max(0, ...l.map((f) => f.shape.width))) as [number, number]
  const flatWide = onLanding?.shape.width ?? 0
  // Under a short view the three of them reach out past both ends of it.
  const [span, need] = [(high - low) * scale, w1 + w2 + flatWide + 2 * APART]
  const x1 = Math.max(EDGE, left - Math.max(0, need - span) / 2)
  const x2 = Math.min(width - EDGE - w2, Math.max(x1 + need, left + span) - w2)
  if (x2 - x1 - w1 < flatWide + 2 * APART - 0.5) return undefined
  const skin = (feature: string, list: readonly Framed[], x: number, from: number, to: number): Stretch => {
    const frames = put(list, [x, row])
    const drop = seen([(from + to) / 2, 0])[0]
    boxes[`callout ${feature}`] = { x: seen([from, 0])[0], y: seen([0, skinAt(shape, from)])[1] - 6, width: (to - from) * scale, height: 14 }
    return { feature, frames, line: surface(body, from, to).map(seen), lead: [[drop, row + ROW * list.length], [drop, seen([0, skinAt(shape, (from + to) / 2)])[1]]] }
  }
  const stretches = [skin(FRONT, first, x1, low, 0), skin(REAR, last, x2, end, high)]
  const flat = hold('landing', [(x1 + w1 + x2 - flatWide) / 2, row], ({ x, y, shape: s }) => [[x + 14, y + s.height], [x + 14, landing - 16], [x0 + (LEDGE - 4) * scale, landing]])
  if (flat) mark('landing', [flat.x + flat.shape.width - 22, flat.y + flat.shape.height], 'down')

  // ---- its sizes ----
  const basics: Basic[] = [{ name: 'length', from: [front, planTop], to: [rear, planTop], at: over - 22, text: formatMm(end) }]
  for (const d of basics) boxes[d.name] = basicBox(d)
  const beam = x0 + high * scale + 18
  const middle = (planTop + planFoot) / 2
  const across: SkinLayout['wide'] = { text: wideText, at: [Math.min(width - EDGE - wideWide / 2, beam + 10 + wideWide / 2), planTop + 24], ends: [[beam, planTop], [beam, planFoot]], line: [[beam, planTop], [beam, planFoot]], from: [[[rear, planTop], [beam + 5, planTop]], [[rear, planFoot], [beam + 5, planFoot]]] }
  boxes.wide = { x: across.at[0] - wideWide / 2, y: across.at[1] - TEXT, width: wideWide, height: TEXT + 4 }
  const roundText = `R${formatMm(shape.radius)}`
  const roundWide = roundText.length * TEXT * 0.62 + 12
  const roundAt = beam + 12 + roundWide / 2
  const tip = seen([high - 6, skinAt(shape, high - 6)])
  const round: SkinLayout['round'] = { text: roundText, box: { x: roundAt - roundWide / 2, y: tip[1] - 44, width: roundWide, height: 26 }, lead: [[roundAt - roundWide / 2, tip[1] - 31], tip] }
  boxes.radius = round.box
  if (roundAt + roundWide / 2 > width - 4) return undefined
  const { note, box } = remark.at(Math.min(width - EDGE - remark.width, beam + APART), Math.min(middle + 4, row - remark.height - 12))
  boxes.note = { ...box, height: 2 * note.row + 4 }
  if (note.frame) boxes[note.frame.control.id] = { x: note.frame.x, y: note.frame.y, width: note.frame.shape.width, height: note.frame.shape.height - 1 }

  // ---- the two views ----
  const cut = (from: number, to: number, wall: number, ledgeTo: number): Vec2[] => {
    const flip = from < wall ? 1 : -1
    const far = flip > 0 ? from : to
    const steps = [0, 0.5, 1].map((u) => far + (ledgeTo - far) * u)
    const break_ = wavy(seen([far, under(far)]), seen([far, skinAt(shape, far)]), 2)
    const upper = surface(body, from, to).map(seen)
    return [...break_, ...(flip > 0 ? upper : [...upper].reverse()), seen([wall, 0]), seen([ledgeTo, 0]), ...[...steps].reverse().slice(0, -1).map((x) => seen([x, Math.min(-6, under(x))]))]
  }
  const sides = [cut(low, 0, 0, LEDGE), cut(end, high, end, end - LEDGE)]
  const [l, r] = [x0 + low * scale, x0 + high * scale]
  boxes.plan = { x: l, y: over, width: r - l, height: bottom - over }
  boxes.section = { x: l, y: landing - shape.crest[1] * scale, width: r - l, height: sectionTall * scale }
  return {
    width, height, text: TEXT, scale, stretches, letters: [], basics, round, wide: across, faces, datums, note, boxes, meet: undefined,
    sides, hatch: sides.flatMap((s) => hatched(s, 9)),
    plan: { outline: [...wavy([l, over], [r, over], 2), ...wavy([r, over], [r, bottom], 2), ...wavy([r, bottom], [l, bottom], 2), ...wavy([l, bottom], [l, over], 2)], open, ledge },
    holes: shape.holes.at.map(([x, z]) => ({ at: [x0 + x * scale, planFoot - z * scale] as Vec2, radius: Math.max(2.4, (shape.holes.size / 2) * scale) })),
    leads: Object.fromEntries([...stretches.filter((s) => s.frames.length).map((s) => [`surface ${s.feature}`, s.lead] as const), ['radius', round.lead], ...faces.map((f) => [f.placed.control.id, f.lead] as const)]),
  }
}
