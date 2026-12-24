import { type Control, controlsOn, type CylinderPattern, type Part, type SizeLimits, type Turned, type Vec2 } from '../engine'
import { frameShape } from './cells'
import { formatAbout, formatLimits } from './format'
import { textWidth, wavy } from './glyphs'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'
import { generalNote, type GeneralNote, generalProfile } from './note'

export type RodLayout = {
  text: number
  /** Pixels per mm, the same both ways. */
  scale: number
  /** Everything between the ends, which is what the size is for. */
  own: { id: string; box: Box }
  /** Around the whole rod, with its head. */
  view: Box
  /** The edge of the rod, and the lines across it where its shape changes. */
  outline: Vec2[]
  across: Vec2[][]
  /** The two edges where a long rod is broken off, because it is drawn shorter than it is. */
  breaks: Vec2[][]
  callout: { x: number; y: number; limits: string }
  /** Frames under the size callout, then frames that point at the surface. */
  onSize: PlacedFrame[]
  onSurface: PlacedFrame[]
  /** The locked frame on the end of the rod. */
  locked: PlacedFrame[]
  /** For the shape of the ends. */
  note: GeneralNote | undefined
  /** Where the line of the size runs, just past the left end of the rod. */
  beside: number
  /** Leaders, by the name of what they start from. They end on the rod. */
  leads: Record<string, Vec2[]>
  datum: PlacedDatum
  length: PlacedSize
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
const [LEFT, RIGHT, FOOT] = [46, 34, 46] as const
/** A rod that would be thinner than this is broken off and drawn thicker. */
const [THIN, THICK] = [28, 64] as const

/** A rod or a pin by itself: one round feature that is as long as the part. */
export const loneRod = ({ features }: Part): CylinderPattern | undefined => {
  const [rod, ...others] = features.filter((f) => f.kind === 'cylinders')
  return rod?.material === 'external' && rod.centers.length === 1 && rod.height && !others.length ? rod : undefined
}

const touch = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** Places the view of a rod from the side and all its callouts on a sheet of this size, in pixels. */
export function layoutRod(part: Part, width: number, height: number): RodLayout {
  // The general note goes in the top corner, or under the rod where that corner is taken.
  const first = place(part, width, height, true)
  const { note, ...others } = first.boxes
  return note && Object.values(others).some((b) => touch(b, note)) ? place(part, width, height, false) : first
}

function place(part: Part, width: number, height: number, noteAbove: boolean): RodLayout {
  const rod = loneRod(part)
  const letter = part.datumFeatures.find((d) => d.feature === rod?.id)?.letter
  if (!rod?.height || !letter) throw new Error(`${part.id} is not a rod that can be drawn`)
  const looks = part.looks && 'ends' in part.looks ? part.looks : undefined
  const { top: head, foot: nose }: { top: Turned; foot: Turned } = looks?.ends ?? { top: [], foot: [] }
  const text = width < 400 ? 15 : 16
  const line = Math.round(text * 1.65)
  const frames = (list: readonly Control[], x: number, y: number): PlacedFrame[] => list.map((control, i) => ({ control, shape: frameShape(control, text), x, y: y + i * line }))
  const widest = (list: readonly PlacedFrame[]) => Math.max(0, ...list.map((f) => f.shape.width))

  // The size stands at the top left, with the frames that belong to it, and a frame on the surface beside it if there is room.
  const controls = controlsOn(part, rod.id)
  const [sized, pointed] = (['size', 'surface'] as const).map((attach) => controls.filter((c) => c.target.attach === attach)) as [Control[], Control[]]
  const limits = `⌀${formatLimits(rod.size)}`
  const wide = Math.max(textWidth(limits, text + 1), widest(frames(sized, 0, 0)))
  const surfaceWide = widest(frames(pointed, 0, 0))
  const locked = part.controls.filter((c) => c.target.feature !== rod.id)
  const lockedWide = widest(frames(locked, 0, 0))
  const general = looks && generalNote(generalProfile(looks.general, letter), text)

  // Two frames never change the scale.
  const block = 39 + Math.max(2, controls.length) * line + 8
  const least = block + line + 14
  const below = FOOT + (general && !noteAbove ? general.height + 8 : 0)
  const [long, radius] = [middle(rod.height), middle(rod.size) / 2]
  const widestEnd = Math.max(radius, ...[...head, ...nose].map(([, r]) => r))
  const [across, up] = [width - LEFT - RIGHT, height - least - below - DATUM_SIZE / 3]
  const whole = Math.min(across / long, up / (2 * widestEnd))
  const broken = looks !== undefined && 2 * radius * whole < THIN
  const scale = broken ? Math.min(THICK / (2 * radius), up / (2 * widestEnd), across / (6 * radius)) : Math.max(looks ? 0 : 3, whole)
  const [w, h] = [broken ? across : long * scale, 2 * widestEnd * scale]
  const spare = Math.max(0, height - least - below - h)
  const above = spare * 0.35
  // In the middle, or further left where the note needs the room beside the size.
  const beforeNote = general && noteAbove ? width - general.width - wide - 6 : Infinity
  const x = Math.max(LEFT, Math.min((width - w + LEFT - RIGHT) / 2, beforeNote))
  const view: Box = { x, y: least + above + spare * 0.2, width: w, height: h }
  const axis = view.y + h / 2
  const [from, to] = [x + (nose.at(-1)?.[0] ?? 0) * scale, x + w - (head.at(-1)?.[0] ?? 0) * scale]
  const box: Box = { x: from, y: axis - radius * scale, width: to - from, height: 2 * radius * scale }
  const beside = x - 26

  // The foot is on the left, where the size is, so that a head is out of the way of it.
  const all: Vec2[] = [
    ...nose.map(([d, r]): Vec2 => [x + d * scale, r]), [from, radius], [to, radius],
    ...[...head].reverse().map(([d, r]): Vec2 => [x + w - d * scale, r]),
  ]
  const upper = all.filter(([u, r], i) => { const before = all[i - 1]; return before?.[0] !== u || before[1] !== r })
  const outline = [...upper.map(([u, r]): Vec2 => [u, axis - r * scale]), ...[...upper].reverse().map(([u, r]): Vec2 => [u, axis + r * scale])]

  const callout = { x: beside + 14, y: above + 26, limits }
  const onSize = frames(sized, callout.x, callout.y + 9)
  const noted = general && noteAbove ? general.at(width - general.width - 6, 8) : general?.at(width - general.width - 6, height - general.height - 4)
  const free = noted && noteAbove ? noted.box.x - 10 : width - 6
  const aside = callout.x + wide + 34 + surfaceWide <= free
  const surfaceX = aside ? callout.x + wide + 34 : callout.x + 14
  const onSurface = frames(pointed, surfaceX, aside ? callout.y - 14 : callout.y + 9 + sized.length * line + 8)
  const foot = (onSurface.at(-1)?.y ?? 0) + line
  const lockedX = width - lockedWide - 6
  const onEnd = frames(locked, lockedX, view.y - 14 - line)
  // Down to the rod, clear of the frame that stands over its right end, and of the shape of its ends.
  const drop = Math.max(surfaceX + 12, from + 12, Math.min(surfaceX + surfaceWide / 2, lockedX - 14, to - 12))

  const last = onEnd[0]
  const out = Math.min(width - 10, x + w + 16)
  const endAt = axis - Math.min(head[0]?.[1] ?? radius, radius) * scale * 0.2
  const leads: Record<string, Vec2[]> = {
    callout: [[callout.x - 4, callout.y - text * 0.35], [beside, callout.y - text * 0.35], [beside, box.y]],
    ...(onSurface[0] && { surface: [[drop, foot], [drop, box.y]] as Vec2[] }),
    ...(last && { [last.control.id]: [[out, last.y + last.shape.height], [out, endAt], [x + w, endAt]] as Vec2[] }),
  }
  const datum: PlacedDatum = { letter, at: [beside, box.y + box.height], toward: 'down' }
  const words = formatAbout(rod.height)
  const length: PlacedSize = { name: 'length', from: x, to: x + w, at: view.y + h + 16, text: words, x: Math.max(x + w / 2, beside + 13 + textWidth(words, text) / 2 + 4) }

  // Broken off beside the leader that comes down on it.
  const gap = [0.5, 0.62, 0.38].map((u) => from + (to - from) * u).find((u) => !onSurface.length || Math.abs(u - drop) > 22) ?? from + (to - from) * 0.74
  const frameBox = (f: PlacedFrame): Box => ({ x: f.x, y: f.y, width: f.shape.width, height: f.shape.height - 1 })
  return {
    text, scale, own: { id: rod.id, box }, view: looks ? view : box, outline, callout, onSize, onSurface, locked: onEnd, note: noted?.note, beside, leads, datum, length,
    across: upper.slice(1, -1).map(([u, r]) => [[u, axis - r * scale], [u, axis + r * scale]]),
    breaks: broken ? [gap - 5, gap + 5].map((u) => wavy([u, box.y - 1], [u, box.y + box.height + 1], 3)) : [],
    boxes: {
      [rod.id]: looks ? view : box,
      callout: { x: callout.x, y: callout.y - text, width: textWidth(limits, text + 1), height: text + 6 },
      ...Object.fromEntries([...onSize, ...onSurface, ...onEnd].map((f) => [f.control.id, frameBox(f)] as const)),
      [`datum ${letter}`]: datumBox(datum),
      length: { x: length.x - textWidth(words, text) / 2, y: length.at + 3, width: textWidth(words, text), height: text + 5 },
      ...(noted && { note: noted.box }),
    },
  }
}
