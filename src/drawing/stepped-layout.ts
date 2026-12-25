import { type Control, controlsOn, type Part, requireFeature, type Vec2 } from '../engine'
import { LEFT, RIGHT, steppedOf } from '../parts/shafts'
import { type FrameShape, frameShape } from './cells'
import { formatLimits } from './format'
import { textWidth } from './glyphs'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame } from './layout'
import { generalNote, type GeneralNote, generalProfile } from './note'

/** A surface with a size: the line across it that says how large it is, the words at one end of that line, and its frames. */
export type SteppedSize = {
  feature: string
  /** What it is called, above its size. The journals have none, because their letters name them. */
  name: { text: string; at: Vec2 } | undefined
  box: Box
  words: string
  at: Vec2
  /** From the words to the far edge of the surface. */
  line: Vec2[]
  onSize: PlacedFrame[]
  /** Frames that point at the surface, with a leader that runs from the lowest of them. */
  onSurface: PlacedFrame[]
  leader: Vec2[] | undefined
}

export type SteppedLayout = {
  /** The size it was laid out at. A sheet too small for all of it is laid out larger, and then drawn smaller. */
  width: number
  height: number
  text: number
  scale: number
  axis: number
  /** Every length of the shaft, from left to right. */
  steps: Box[]
  /** The same as outlines, for those that are solid, and each wheel: its outline and the edges of its blades. */
  solid: Vec2[][]
  wheels: { outline: Vec2[]; blades: Vec2[][] }[]
  /** The player's surfaces, which are above the shaft, and then the two journals below it. */
  sizes: SteppedSize[]
  datums: PlacedDatum[]
  note: GeneralNote
  leads: Record<string, Vec2[]>
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const [EDGE, NAME, TEXT] = [14, 13, 16] as const
const ROW = Math.round(TEXT * 1.65)
/** From the top of a callout to the foot of its size. The name is above that, where there is one. */
const [NAMED, PLAIN] = [NAME + TEXT + 10, TEXT + 6] as const
/** Above the shaft there is always room for two frames under a size, so that nothing moves when one is added. */
const ABOVE = EDGE + NAMED + 2 * ROW + 8 + 22
const BELOW = 24 + PLAIN + 2 + ROW + DATUM_SIZE + 8
/** Between a dimension line and its words, and between two callouts. */
const [BESIDE, APART] = [13, 14] as const

type Turned = { from: number; to: number; r: readonly [number, number] }
/**
 * What the blades of a wheel look like from the side: each goes once from end to end and winds a little around the hub on
 * the way, so that those near the edge are seen closer together.
 */
export function bladesOf(list: readonly Turned[], count = 9, winds = 0.75): Vec2[][] {
  const [start, end] = [list[0]?.from ?? 0, list.at(-1)?.to ?? 0]
  const out = (u: number) => { const on = list.find((l) => u <= l.to + 1e-9); return on ? on.r[0] + ((on.r[1] - on.r[0]) * (u - on.from)) / (on.to - on.from) : 0 }
  return Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (Math.PI * (i + 0.3)) / count
    return Array.from({ length: 13 }, (_p, n): Vec2 => { const t = n / 12; const u = start + (end - start) * t; return [u, out(u) * Math.sin(Math.min(Math.PI / 2, angle + winds * (t - 0.5) ** 2 * 4 * (t < 0.5 ? 0.25 : 1)))] })
  })
}

/** Places the view of a shaft with any number of lengths, and all its callouts, on a sheet of this size. */
export function layoutStepped(part: Part, width: number, height: number): SteppedLayout {
  for (let zoom = 1; zoom > 0.1; zoom *= 0.95) {
    const made = layoutAt(part, width / zoom, height / zoom)
    if (made) return made
  }
  throw new Error(`There is no room for the drawing of ${part.id} on a sheet of ${width} × ${height}`)
}

type Framed = { control: Control; shape: FrameShape }
const widest = (list: readonly Framed[]) => Math.max(0, ...list.map((f) => f.shape.width))

function layoutAt(part: Part, width: number, height: number): SteppedLayout | undefined {
  const body = steppedOf(part)
  if (!body) throw new Error(`${part.id} is not a shaft with steps`)
  const long = body.steps.reduce((sum, s) => sum + s.long, 0)
  const tall = Math.max(...body.steps.map((s) => s.across))
  const scale = Math.min((width - 2 * EDGE) / long, (height - ABOVE - BELOW) / tall, 3.4)
  if (scale < 1.1) return undefined
  const left = (width - long * scale) / 2
  // Whatever height is left over goes above and below the callouts, and not between them and the shaft.
  const spare = height - ABOVE - BELOW - tall * scale
  const [top, foot] = [ABOVE + spare / 2, ABOVE + spare / 2 + tall * scale]
  const axis = (top + foot) / 2
  let x = left
  const steps = body.steps.map(({ across, long: l }): Box => { const box = { x, y: axis - (across * scale) / 2, width: l * scale, height: across * scale }; x += box.width; return box })

  const round = body.steps.map(({ across, taper = [across, across] }, i): Turned => { const { x: from, width: w } = steps[i] as Box; return { from, to: from + w, r: [(taper[0] * scale) / 2, (taper[1] * scale) / 2] } })
  const outline = (list: readonly Turned[]): Vec2[] => [...list.flatMap(({ from, to, r: [a, b] }): Vec2[] => [[from, axis - a], [to, axis - b]]), ...[...list].reverse().flatMap(({ from, to, r: [a, b] }): Vec2[] => [[to, axis + b], [from, axis + a]])]
  // Blades that go on from one length into the next are one wheel.
  const wheels = body.steps.reduce<Turned[][]>((all, s, i) => (!s.blades ? all : body.steps[i - 1]?.blades ? [...all.slice(0, -1), [...all.at(-1) ?? [], round[i] as Turned]] : [...all, [round[i] as Turned]]), [])
    .map((list) => ({ outline: outline(list), blades: bladesOf(list).map((b) => b.map(([u, y]): Vec2 => [u, axis + y])) }))
  const solid = round.flatMap((r, i) => (body.steps[i]?.blades ? [] : [outline([r])]))

  const boxes: Record<string, Box> = Object.fromEntries(steps.map((s, i) => [`step ${i + 1}`, s]))
  const datums: PlacedDatum[] = []
  const put = (list: readonly Framed[], at: Vec2): PlacedFrame[] => list.map((f, i) => {
    const placed = { ...f, x: at[0], y: at[1] + i * ROW }
    boxes[f.control.id] = { x: placed.x, y: placed.y, width: f.shape.width, height: f.shape.height - 1 }
    return placed
  })
  /** The callouts that are done, on each side of the shaft, as how far they reach to the right. */
  const reached = { above: 0, below: 0 }

  const place = (index: number, over: boolean, toLeft: boolean): SteppedSize | undefined => {
    const feature = body.steps[index]?.feature
    const box = steps[index]
    if (!feature || !box) throw new Error(`Nothing says what length ${index + 1} of ${part.id} is called`)
    const frames = controlsOn(part, feature).map((control): Framed => ({ control, shape: frameShape(control, TEXT) }))
    const [sized, pointed] = (['size', 'surface'] as const).map((attach) => frames.filter((f) => f.control.target.attach === attach || (!over && attach === 'size'))) as [Framed[], Framed[]]
    const words = `⌀${formatLimits(requireFeature(part, feature, 'turned').size)}`
    const wide = Math.max(textWidth(words, TEXT + 1), widest(sized), widest(over ? pointed : []), over ? textWidth(feature.toUpperCase(), NAME) : 0)

    // The line crosses its surface near one side, and the words stand on the other side of the line.
    const inset = Math.min(box.width * 0.28, 22)
    let across = toLeft ? box.x + box.width - inset : box.x + inset
    let from = toLeft ? across - BESIDE - wide : across + BESIDE
    from = Math.min(from, width - 6 - wide)
    if (!toLeft) across = Math.max(box.x + 7, Math.min(across, from - BESIDE))
    const side = over ? 'above' : 'below'
    if (from < 6 || (!toLeft && across + BESIDE > from + 1) || (!toLeft && over && across - 8 < reached[side]) || from < reached[side] + (reached[side] ? APART : 0)) return undefined
    reached[side] = from + wide

    const y = over ? top - ABOVE + EDGE + NAMED : foot + 24 + PLAIN - 4
    const middle = y - TEXT * 0.36
    const wordsWide = textWidth(words, TEXT + 1)
    const starts = toLeft ? from + wide - wordsWide : from
    boxes[over ? `callout ${feature}` : `size ${feature}`] = { x: starts, y: y - TEXT, width: wordsWide, height: TEXT + 6 }
    if (over) boxes[`name ${feature}`] = { x: from, y: y - TEXT - NAME - 2, width: textWidth(feature.toUpperCase(), NAME), height: NAME }
    const at = (list: readonly Framed[]) => (toLeft ? from + wide - widest(list) : from)
    const onSize = put(sized, [at(sized), y + 7])
    const onSurface = over ? put(pointed, [at(pointed), y + 7 + sized.length * ROW + (sized.length ? 8 : 0)]) : []
    const last = onSurface.at(-1)
    const lands = Math.max(across + 14, Math.min(box.x + box.width - 6, from + 16))
    if (last && (lands < from + 4 || lands > from + widest(pointed) - 4)) return undefined
    const letter = part.datumFeatures.find((d) => d.feature === feature)?.letter
    if (letter) {
      const d: PlacedDatum = { letter, at: [at(sized) + (toLeft ? widest(sized) - 24 : 24), y + 7 + sized.length * ROW], toward: 'down' }
      datums.push(d)
      boxes[`datum ${letter}`] = datumBox(d)
    }
    return {
      feature, box, words, onSize, onSurface, at: [starts, y], name: over ? { text: feature.replaceAll('-', ' '), at: [from, y - TEXT - 4] } : undefined,
      line: [[toLeft ? starts + wordsWide + 4 : starts - 4, middle], [across, middle], [across, over ? box.y + box.height : box.y]],
      leader: last && [[lands, last.y + last.shape.height], [lands, box.y]],
    }
  }

  // What hangs over past the journals is wide, so their callouts go under that, and the note above it.
  const [first, last] = [LEFT, RIGHT].map((id) => body.steps.findIndex((s) => s.feature === id)) as [number, number]
  const over = first > 0 || last < body.steps.length - 1
  const named = body.steps.flatMap((s, i) => (s.feature && s.feature !== LEFT && s.feature !== RIGHT ? [i] : []))
  const sizes: SteppedSize[] = []
  for (const [index, above, toLeft] of [...named.map((i) => [i, true, false] as const), [first, false, over] as const, [last, false, !over] as const]) {
    const made = place(index, above, toLeft)
    if (!made) return undefined
    sizes.push(made)
  }
  const remark = generalNote(generalProfile(body.general, part.seating[0] ?? ''), TEXT, 'narrow')
  const [one, other] = sizes.slice(-2) as [SteppedSize, SteppedSize]
  // The note goes between the callouts of the two journals, or into the corner that the player's surfaces leave free.
  const [from, to] = over
    ? [EDGE - APART, Math.min(...sizes.slice(0, -2).map((s) => Math.min(s.line.at(-1)?.[0] ?? width, s.name?.at[0] ?? width)))]
    : [Math.max(one.at[0] + textWidth(one.words, TEXT + 1), ...one.onSize.map((f) => f.x + f.shape.width)), Math.min(other.at[0], ...other.onSize.map((f) => f.x))]
  if (to - from < remark.width + 2 * APART) return undefined
  // Above what hangs over on the left, and off it.
  const beneath = Math.min(height, ...steps.filter((s) => s.x < EDGE + remark.width + APART).map((s) => s.y))
  if (over && beneath - EDGE < remark.height) return undefined
  const { note, box: noteBox } = over ? remark.at(EDGE, Math.max(EDGE / 2, Math.min(top - ABOVE + EDGE, beneath - remark.height - 10))) : remark.at((from + to - remark.width) / 2, foot + 20)
  boxes.note = { ...noteBox, height: 2 * note.row + 4 }
  if (note.frame) boxes[note.frame.control.id] = { x: note.frame.x, y: note.frame.y, width: note.frame.shape.width, height: note.frame.shape.height - 1 }
  if (noteBox.y + noteBox.height > height - 2) return undefined

  const leads = Object.fromEntries(sizes.flatMap((s) => [[`size ${s.feature}`, s.line] as const, ...(s.leader ? [[`surface ${s.feature}`, s.leader] as const] : [])]))
  return { width, height, text: TEXT, scale, axis, steps, solid, wheels, sizes, datums, note, leads, boxes }
}
