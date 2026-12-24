import { type Control, controlsOn, type Part, type SizeLimits, type Slab, type Vec2 } from '../engine'
import { frameShape } from './cells'
import { formatAbout } from './format'
import { textWidth } from './glyphs'
import { type Box, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'

export type SlabLayout = {
  text: number
  /** Pixels per mm, the same both ways. */
  scale: number
  own: { id: string; box: Box }
  callout: { x: number; y: number; limits: string }
  /** Frames under the thickness, then frames that point at the top face. */
  onSize: PlacedFrame[]
  onSurface: PlacedFrame[]
  /** The locked frames, on the outside and on the face it stands on. */
  locked: PlacedFrame[]
  /** Where the line of the thickness runs, just past the left side. */
  beside: number
  /** How far to the right the line of the datum face is carried on. */
  past: number
  /** Leaders, by the name of what they start from. */
  leads: Record<string, Vec2[]>
  datum: PlacedDatum
  across: PlacedSize
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
const LEFT = 46

/** The thickness of a round cover or spacer that carries the frames, and how wide the part is. */
export function slabOf({ features }: Part): { slab: Slab; diameter: SizeLimits } | undefined {
  const slab = features.find((f) => f.kind === 'slab')
  const round = features.find((f) => f.kind === 'cylinders')
  return slab && round && { slab, diameter: round.size }
}

/** Places the view of a round cover or spacer from the side, and all its callouts, on a sheet of this size in pixels. */
export function layoutSlab(part: Part, width: number, height: number): SlabLayout {
  const found = slabOf(part)
  const face = part.datumFeatures[0]
  if (!found || !face) throw new Error(`${part.id} is not a cover or a spacer that can be drawn`)
  const { slab, diameter } = found
  const text = width < 400 ? 15 : 16
  const line = Math.round(text * 1.65)
  const place = (list: readonly Control[], x: number, y: number): PlacedFrame[] => list.map((control, i) => ({ control, shape: frameShape(control, text), x, y: y + i * line }))
  const widest = (list: readonly PlacedFrame[]) => Math.max(0, ...list.map((f) => f.shape.width))

  const controls = controlsOn(part, slab.id)
  const [sized, pointed] = (['size', 'surface'] as const).map((attach) => controls.filter((c) => c.target.attach === attach)) as [Control[], Control[]]
  const limits = formatAbout(slab.size)
  const wide = Math.max(textWidth(limits, text + 1), widest(place(sized, 0, 0)))
  const surfaceWide = widest(place(pointed, 0, 0))
  const onDatum = slab.from === undefined ? [] : controlsOn(part, slab.from)
  const onOutside = part.controls.filter((c) => c.target.feature !== slab.id && !onDatum.includes(c))
  const datumWide = widest(place(onDatum, 0, 0))

  // Two frames never change the scale.
  const least = 39 + Math.max(2, controls.length) * line + 8 + line + 14
  const right = Math.max(54, datumWide ? datumWide + 34 : 0)
  // The diameter, its frame, and the letter of a face that is at the bottom.
  const foot = 16 + text + 12 + onOutside.length * line + 8
  const [long, thick] = [middle(diameter), middle(slab.size)]
  const scale = Math.max(1.6, Math.min((width - LEFT - right) / long, (height - least - foot) / thick, 7))
  const [w, h] = [long * scale, thick * scale]
  const spare = Math.max(0, height - least - foot - h)
  const above = spare * 0.35
  const top = least + above + spare * 0.2
  const x = Math.max(LEFT, (width - w + LEFT - right) / 2)
  const box: Box = { x, y: top, width: w, height: h }
  const beside = x - 26

  const callout = { x: beside + 14, y: above + 26, limits }
  const onSize = place(sized, callout.x, callout.y + 9)
  const aside = callout.x + wide + 34 + surfaceWide <= width - 6
  const surfaceX = aside ? callout.x + wide + 34 : callout.x + 14
  const onSurface = place(pointed, surfaceX, aside ? callout.y - 14 : callout.y + 9 + sized.length * line + 8)
  const ends = (onSurface.at(-1)?.y ?? 0) + line
  // Down to the face, clear of the center line.
  const wanted = Math.max(surfaceX + 12, x + 16, Math.min(surfaceX + surfaceWide / 2, x + w * 0.7))
  const [axis, clear] = [x + w / 2, 16]
  const drop = Math.min(x + w - 16, Math.abs(wanted - axis) >= clear ? wanted : axis - clear >= surfaceX + 8 && wanted <= axis ? axis - clear : axis + clear)

  // The face it seats on is at the top of a cover and at the bottom of a spacer.
  const low = slab.from !== undefined
  const level = low ? top + h : top
  const datum: PlacedDatum = { letter: face.letter, at: [x + w + 27, level], toward: 'down' }
  const words = `⌀${formatAbout(diameter)}`
  const across: PlacedSize = { name: 'outside', from: x, to: x + w, at: top + h + 16, text: words, x: x + w / 2 }
  const outsideX = Math.max(6, x + w / 2 - widest(place(onOutside, 0, 0)) / 2)
  const under = place(onOutside, outsideX, across.at + text + 10)
  const beyond = place(onDatum, x + w + 24, level - 14 - onDatum.length * line - 8)
  const first = beyond[0]

  const leads: Record<string, Vec2[]> = {
    callout: [[callout.x - 4, callout.y - text * 0.35], [beside, callout.y - text * 0.35], [beside, top]],
    ...(onSurface[0] && { surface: [[drop, ends], [drop, top]] as Vec2[] }),
    // Down onto the line that carries the face on past the part.
    ...(first && { [first.control.id]: [[x + w + 27, first.y + first.shape.height], [x + w + 27, level]] as Vec2[] }),
  }
  const frameBox = (f: PlacedFrame): Box => ({ x: f.x, y: f.y, width: f.shape.width, height: f.shape.height - 1 })
  return {
    text, scale, own: { id: slab.id, box }, callout, onSize, onSurface, locked: [...under, ...beyond], beside, past: x + w + 38, leads, datum, across,
    boxes: {
      [slab.id]: box,
      callout: { x: callout.x, y: callout.y - text, width: textWidth(limits, text + 1), height: text + 6 },
      ...Object.fromEntries([...onSize, ...onSurface, ...under, ...beyond].map((f) => [f.control.id, frameBox(f)] as const)),
      [`datum ${face.letter}`]: datumBox(datum),
      outside: { x: across.x - textWidth(words, text) / 2, y: across.at + 3, width: textWidth(words, text), height: text + 5 },
    },
  }
}
