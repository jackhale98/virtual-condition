import { type Control, controlsOn, type Part, type SizeLimits, type TurnedSurface, type Vec2 } from '../engine'
import { type FrameShape, frameShape } from './cells'
import { formatAbout, formatLimits } from './format'
import { textWidth } from './glyphs'
import { type Box, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'

/** A surface that carries a datum axis: its size beside the shaft, its locked frame, and its datum symbol. */
export type PlacedJournal = {
  id: string
  box: Box
  limits: string
  /** Where the words of its size start, on their baseline. */
  words: Vec2
  /** Where its dimension line runs, just beyond the end of the shaft. */
  beside: number
  frame: PlacedFrame | undefined
  datum: PlacedDatum | undefined
}

export type ShaftLayout = {
  text: number
  /** Pixels per mm, the same both ways. */
  scale: number
  /** The height of the center line. */
  axis: number
  own: { id: string; box: Box }
  journals: PlacedJournal[]
  callout: { x: number; y: number; limits: string }
  /** Frames under the size callout, then frames that point at the surface. */
  onSize: PlacedFrame[]
  onSurface: PlacedFrame[]
  /** `size` is the dimension line of the player's surface. The others are leaders, by the name of their frame. */
  lines: { size: Vec2[]; surface?: Vec2[] } & Record<string, Vec2[]>
  /** How long each surface is, from end to end, under the shaft. */
  lengths: PlacedSize[]
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
/** Room at each end for a journal's dimension line and its datum symbol. */
const END = 46
const BESIDE = 32
/** From the shaft down to the line of the lengths, and to the foot of their words. */
const LENGTHS = { line: 15, foot: 40 } as const

/** Down from a frame or a size, sideways where nothing is in the way, and on to the shaft. */
const drop = (from: Vec2, x: number, turn: number, y: number): Vec2[] =>
  Math.abs(from[0] - x) < 1 ? [[x, from[1]], [x, y]] : [from, [from[0], turn], [x, turn], [x, y]]

/** Places the view of a shaft and all its callouts on a sheet of this size, in pixels. */
export function layoutShaft(part: Part, width: number, height: number): ShaftLayout {
  const turned = part.features.filter((f): f is TurnedSurface => f.kind === 'turned')
  const letterOf = (id: string) => part.datumFeatures.find((d) => d.feature === id)?.letter
  const [first, surface, last] = turned
  if (!first || !surface || !last || turned.length !== 3 || letterOf(surface.id) || !letterOf(first.id) || !letterOf(last.id)) {
    throw new Error(`${part.id} needs a turned surface between two journals to be drawn`)
  }
  const text = width < 400 ? 15 : 16
  const shape = (control: Control) => frameShape(control, text)
  const line = Math.round(text * 1.65)
  const long = turned.map((f) => (f.length ? middle(f.length) : 20))
  const longOf = (i: number) => long[i] ?? 0
  const [across, tall] = [long.reduce((a, b) => a + b, 0), Math.max(...turned.map((f) => middle(f.size)))]

  // The player's callouts come first. Frames on the surface go beside the size if there is room, and under it if not.
  const controls = controlsOn(part, surface.id).map((control) => ({ control, shape: shape(control) }))
  const [sized, pointed] = (['size', 'surface'] as const).map((attach) => controls.filter((c) => c.control.target.attach === attach)) as [typeof controls, typeof controls]
  const widest = (list: typeof controls) => Math.max(0, ...list.map((f) => f.shape.width))
  const limits = `⌀${formatLimits(surface.size)}`
  const calloutWidth = textWidth(limits, text + 1)
  const [sizeWidth, surfaceWidth] = [Math.max(calloutWidth, widest(sized)), widest(pointed)]
  const start = END + longOf(0) * 1.5 + 34
  const aside = start + sizeWidth + 26 + surfaceWidth <= width - 8
  const ownWidth = aside && pointed.length ? sizeWidth + 26 + surfaceWidth : Math.max(sizeWidth, surfaceWidth)
  const sizeFoot = 39 + sized.length * line
  const ownFoot = aside ? Math.max(sizeFoot, 14 + pointed.length * line) : sizeFoot + (pointed.length ? 8 + pointed.length * line : 0)

  // Then the two journals, then the shaft, with its lengths under it. Two frames never change the scale.
  const row = Math.max(ownFoot, 39 + line) + 14
  const rowHeight = text + 8 + line
  const least = row + rowHeight + 12
  const scale = Math.max(1.2, Math.min((width - 2 * END) / across, (height - least - LENGTHS.foot - 8) / tall))
  const [w, h] = [across * scale, tall * scale]
  const spare = Math.max(0, height - least - LENGTHS.foot - 8 - h)
  const [above, down] = [spare * 0.3, Math.min(26, spare * 0.25)]
  const top = least + above + down
  const [left, axis, foot] = [(width - w) / 2, top + h / 2, top + h]
  const boxFor = (f: TurnedSurface, i: number): Box => {
    const size = middle(f.size) * scale
    return { x: left + long.slice(0, i).reduce((a, b) => a + b, 0) * scale, y: axis - size / 2, width: longOf(i) * scale, height: size }
  }

  const rowTop = top - 12 - rowHeight
  const journals = [first, last].map((f, side): PlacedJournal => {
    const box = boxFor(f, side * 2)
    const beside = side ? box.x + box.width + BESIDE : box.x - BESIDE
    const control = controlsOn(part, f.id)[0]
    const s = control && shape(control)
    const words = `⌀${formatLimits(f.size)}`
    const from = (wide: number) => (side ? beside - 10 - wide : beside + 10)
    const letter = letterOf(f.id)
    return {
      id: f.id, box, limits: words, beside,
      words: [from(textWidth(words, text)), rowTop + text - 2],
      frame: s && { control, shape: s, x: from(s.width), y: rowTop + text + 8 },
      datum: letter === undefined ? undefined : { letter, at: [beside, box.y + box.height], toward: 'down' },
    }
  })
  const [one, other] = journals as [PlacedJournal, PlacedJournal]
  const own = { id: surface.id, box: boxFor(surface, 1) }

  // Lines from the player's callouts to the shaft pass between the callouts of the journals.
  const reach = (j: PlacedJournal) => Math.max(textWidth(j.limits, text), j.frame?.shape.width ?? 0) + 10
  const [from, to] = [Math.max(one.beside + reach(one), own.box.x) + 9, Math.min(other.beside - reach(other), own.box.x + own.box.width) - 9]
  const clear = (x: number, a = from, b = to) => Math.max(a, Math.min(b, x))
  const calloutX = Math.max(24, Math.min(Math.max(start, from + 14), width - 8 - ownWidth))
  const callout = { x: calloutX, y: above + 28, limits }
  const place = (list: typeof controls, x: number, y: number): PlacedFrame[] => list.map((f, i) => ({ ...f, x, y: y + i * line }))
  const onSize = place(sized, calloutX, above + 39)
  const surfaceX = aside ? calloutX + sizeWidth + 26 : calloutX
  const surfaceY = above + (aside ? 14 : sizeFoot + 8)
  const onSurface = place(pointed, surfaceX, surfaceY)

  const turn = (rowTop + above + ownFoot) / 2 + 1
  const sizeAt = clear(calloutX - 14, from, pointed.length ? to - 22 : to)
  const size: Vec2[] = [[calloutX - 4, callout.y - text * 0.35], ...drop([calloutX - 14, callout.y - text * 0.35], sizeAt, turn - 3, foot)]
  const leaves = surfaceX + Math.min(surfaceWidth - 12, Math.max(12, clear(surfaceX + surfaceWidth * 0.5, sizeAt + 18) - surfaceX))
  const lines: ShaftLayout['lines'] = { size }
  if (pointed.length) lines.surface = drop([leaves, surfaceY + pointed.length * line], clear(leaves, sizeAt + 18), turn + 3, own.box.y)
  for (const { frame, box } of journals) {
    if (!frame) continue
    const x = Math.max(frame.x + 8, Math.min(frame.x + frame.shape.width - 8, box.x + box.width / 2))
    lines[frame.control.id] = [[x, frame.y + frame.shape.height], [x, box.y]]
  }

  const lengths = turned.flatMap((f, i): PlacedSize[] => {
    const { x, width: wide } = boxFor(f, i)
    return f.length ? [{ name: `length of ${f.id}`, from: x, to: x + wide, at: foot + LENGTHS.line, text: formatAbout(f.length), x: x + wide / 2 }] : []
  })

  const boxes: Record<string, Box> = {
    [own.id]: own.box,
    callout: { x: callout.x, y: callout.y - text, width: calloutWidth, height: text + 6 },
  }
  const frameBox = ({ x, y, shape: s }: { x: number; y: number; shape: FrameShape }): Box => ({ x, y, width: s.width, height: s.height - 1 })
  for (const f of [...onSize, ...onSurface]) boxes[f.control.id] = frameBox(f)
  for (const j of journals) {
    boxes[j.id] = j.box
    boxes[`size of ${j.id}`] = { x: j.words[0], y: j.words[1] - text, width: textWidth(j.limits, text), height: text + 4 }
    if (j.frame) boxes[j.frame.control.id] = frameBox(j.frame)
    if (j.datum) boxes[`datum ${j.datum.letter}`] = datumBox(j.datum)
  }
  for (const s of lengths) boxes[s.name] = { x: s.x - textWidth(s.text, text) / 2, y: s.at + 3, width: textWidth(s.text, text), height: text + 5 }
  return { text, scale, axis, own, journals, callout, onSize, onSurface, lines, lengths, boxes }
}
