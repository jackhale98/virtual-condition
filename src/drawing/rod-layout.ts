import { type Control, controlsOn, type CylinderPattern, type Part, type SizeLimits, type Vec2 } from '../engine'
import { frameShape } from './cells'
import { formatAbout, formatLimits } from './format'
import { textWidth } from './glyphs'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'

export type RodLayout = {
  text: number
  /** Pixels per mm, the same both ways. */
  scale: number
  own: { id: string; box: Box }
  callout: { x: number; y: number; limits: string }
  /** Frames under the size callout, then frames that point at the surface. */
  onSize: PlacedFrame[]
  onSurface: PlacedFrame[]
  /** The locked frame on the end of the rod. */
  locked: PlacedFrame[]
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

/** A rod or a pin by itself: one round feature that is as long as the part. */
export const loneRod = ({ features }: Part): CylinderPattern | undefined => {
  const [rod, ...others] = features.filter((f) => f.kind === 'cylinders')
  return rod?.material === 'external' && rod.centers.length === 1 && rod.height && !others.length ? rod : undefined
}

/** Places the view of a rod from the side and all its callouts on a sheet of this size, in pixels. */
export function layoutRod(part: Part, width: number, height: number): RodLayout {
  const rod = loneRod(part)
  const letter = part.datumFeatures.find((d) => d.feature === rod?.id)?.letter
  if (!rod?.height || !letter) throw new Error(`${part.id} is not a rod that can be drawn`)
  const text = width < 400 ? 15 : 16
  const line = Math.round(text * 1.65)
  const place = (list: readonly Control[], x: number, y: number): PlacedFrame[] => list.map((control, i) => ({ control, shape: frameShape(control, text), x, y: y + i * line }))
  const widest = (list: readonly PlacedFrame[]) => Math.max(0, ...list.map((f) => f.shape.width))

  // The size stands at the top left, with the frames that belong to it, and a frame on the surface beside it if there is room.
  const controls = controlsOn(part, rod.id)
  const [sized, pointed] = (['size', 'surface'] as const).map((attach) => controls.filter((c) => c.target.attach === attach)) as [Control[], Control[]]
  const limits = `⌀${formatLimits(rod.size)}`
  const wide = Math.max(textWidth(limits, text + 1), widest(place(sized, 0, 0)))
  const surfaceWide = widest(place(pointed, 0, 0))
  const locked = part.controls.filter((c) => c.target.feature !== rod.id)
  const lockedWide = widest(place(locked, 0, 0))

  // Two frames never change the scale.
  const block = 39 + Math.max(2, controls.length) * line + 8
  const least = block + line + 14
  const [long, across] = [middle(rod.height), middle(rod.size)]
  const scale = Math.max(3, Math.min((width - LEFT - RIGHT) / long, (height - least - FOOT - DATUM_SIZE / 3) / across))
  const [w, h] = [long * scale, across * scale]
  const spare = Math.max(0, height - least - FOOT - h)
  const above = spare * 0.35
  const top = least + above + spare * 0.2
  const x = (width - w + LEFT - RIGHT) / 2
  const box: Box = { x, y: top, width: w, height: h }
  const beside = x - 26

  const callout = { x: beside + 14, y: above + 26, limits }
  const onSize = place(sized, callout.x, callout.y + 9)
  const aside = callout.x + wide + 34 + surfaceWide <= width - 6
  const surfaceX = aside ? callout.x + wide + 34 : callout.x + 14
  const onSurface = place(pointed, surfaceX, aside ? callout.y - 14 : callout.y + 9 + sized.length * line + 8)
  const foot = (onSurface.at(-1)?.y ?? 0) + line
  const lockedX = width - lockedWide - 6
  const onEnd = place(locked, lockedX, top - 14 - line)
  // Down to the rod, clear of the frame that stands over its right end.
  const drop = Math.max(surfaceX + 12, Math.min(surfaceX + surfaceWide / 2, lockedX - 14))

  const last = onEnd[0]
  const out = Math.min(width - 10, x + w + 16)
  const leads: Record<string, Vec2[]> = {
    callout: [[callout.x - 4, callout.y - text * 0.35], [beside, callout.y - text * 0.35], [beside, top]],
    ...(onSurface[0] && { surface: [[drop, foot], [drop, top]] as Vec2[] }),
    ...(last && { [last.control.id]: [[out, last.y + last.shape.height], [out, top + h * 0.4], [x + w, top + h * 0.4]] as Vec2[] }),
  }
  const datum: PlacedDatum = { letter, at: [beside, top + h], toward: 'down' }
  const words = formatAbout(rod.height)
  const length: PlacedSize = { name: 'length', from: x, to: x + w, at: top + h + 16, text: words, x: Math.max(x + w / 2, beside + 13 + textWidth(words, text) / 2 + 4) }

  const frameBox = (f: PlacedFrame): Box => ({ x: f.x, y: f.y, width: f.shape.width, height: f.shape.height - 1 })
  return {
    text, scale, own: { id: rod.id, box }, callout, onSize, onSurface, locked: onEnd, beside, leads, datum, length,
    boxes: {
      [rod.id]: box,
      callout: { x: callout.x, y: callout.y - text, width: textWidth(limits, text + 1), height: text + 6 },
      ...Object.fromEntries([...onSize, ...onSurface, ...onEnd].map((f) => [f.control.id, frameBox(f)] as const)),
      [`datum ${letter}`]: datumBox(datum),
      length: { x: length.x - textWidth(words, text) / 2, y: length.at + 3, width: textWidth(words, text), height: text + 5 },
    },
  }
}
