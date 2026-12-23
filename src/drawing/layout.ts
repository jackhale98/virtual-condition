import { type Control, controlsOn, type CylinderPattern, type Edge, type Part, type Vec2 } from '../engine'
import { type FrameShape, frameShape } from './cells'
import { formatLimits } from './format'
import { textWidth } from './glyphs'

export type Box = { x: number; y: number; width: number; height: number }
export type PlacedFrame = { control: Control; shape: FrameShape; x: number; y: number }

export type PlateLayout = {
  width: number
  height: number
  /** Text size in pixels. It never drops below what can be read, however small the views are. */
  text: number
  /** Pixels per mm, the same in both views. */
  scale: number
  pattern: CylinderPattern
  front: Box
  side: Box
  /** Which side the datum face is on in the side view. Pins stick out of that face. */
  faceRight: boolean
  holes: Vec2[]
  /** Of a hole as drawn, in pixels. */
  radius: number
  callout: { x: number; y: number; count: string; limits: string }
  /** Frames under the size callout, then frames that point at the surface. */
  onSize: PlacedFrame[]
  onSurface: PlacedFrame[]
  /** `lead` is where its leader comes down on the outline. */
  profile: (PlacedFrame & { lead: number }) | undefined
  flatness: PlacedFrame | undefined
  /** Where each datum feature symbol touches what it identifies. */
  datums: { letter: string; at: Vec2; toward: 'left' | 'right' | 'down' }[]
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const THICKNESS = 14
const PIN_HEIGHT = 26
/** Height taken by a datum feature symbol, from its point to the far side of its box. */
export const DATUM_SIZE = 41

/** The first place from `from` onward, up to `to`, that is at least `clear` away from every hole. */
function leadBetween(from: number, holes: readonly number[], clear: number, to: number): number {
  let x = from + 26
  for (const hole of [...new Set(holes)].sort((a, b) => a - b)) if (Math.abs(x - hole) < clear) x = hole + clear
  const [last] = holes
  // On a small sheet, squeeze in just before the hole that the size leader points to.
  return Math.min(to, last !== undefined && x > last - clear && last - clear > from ? last - clear : x)
}

/** Places the two views of a plate and all its callouts on a sheet of this size, in pixels. */
export function layoutPlate(part: Part, width: number, height: number): PlateLayout {
  const pattern = part.features.find((f): f is CylinderPattern => f.kind === 'cylinders')
  const outline = part.features.find((f): f is Edge => f.kind === 'edge')
  if (!pattern || !outline) throw new Error(`${part.id} needs a pattern and an outline to be drawn`)
  const pins = pattern.material === 'external'
  const [across, up] = [0, 1].map((k) => 2 * Math.max(...outline.stations.map((s) => Math.abs(s[k as 0 | 1])))) as [number, number]

  const text = width < 400 ? 15 : 16
  const shape = (control: Control) => frameShape(control, text)
  const [left, right, bottom] = [52, 56, 66]
  const sizeFrames = controlsOn(part, pattern.id).filter((c) => c.target.attach === 'size').map(shape)
  const line = shape({ id: '', characteristic: 'position', target: { feature: '', attach: 'size' }, composite: false, segments: [{ value: 0, diameter: false, datums: [] }] }).height
  const least = 38 + 2 * line + DATUM_SIZE + 8

  // The views take all the room the callouts leave.
  const depth = THICKNESS + (pins ? PIN_HEIGHT : 0)
  const scale = Math.max(60 / Math.max(across, up), Math.min((height - least - bottom) / up, (width - left - right) / (1.27 * across + depth)))
  const [plateWidth, plateHeight] = [across * scale, up * scale]
  const spare = Math.max(0, height - least - bottom - plateHeight)
  const top = least + spare * 0.6
  const between = Math.max(0.27 * plateWidth, Math.min(110, width - left - right - plateWidth - depth * scale))
  const front: Box = { x: left, y: top, width: plateWidth, height: plateHeight }
  const side: Box = { x: left + plateWidth + between, y: top, width: depth * scale, height: plateHeight }
  const holes = pattern.centers.map(([x, y]): Vec2 => [front.x + plateWidth / 2 + x * scale, front.y + plateHeight / 2 - y * scale])

  const radius = Math.max(5, (pattern.size.max / 2) * scale)
  const [first] = holes
  if (!first) throw new Error(`${pattern.id} has no members`)
  const count = pattern.statedCount > 1 ? `${pattern.statedCount}X` : ''
  const limits = `⌀${formatLimits(pattern.size)}`
  const calloutWidth = textWidth(`${count}${count && ' '}${limits}`, text + 1)
  const widest = Math.max(calloutWidth, ...sizeFrames.map((f) => f.width))
  const callout = { x: Math.max(24, Math.min(first[0] + 20, width - widest - 10)), y: top - least + 28, count, limits }

  const controls = controlsOn(part, pattern.id)
  const place = (attach: 'size' | 'surface', x: number, y: number): PlacedFrame[] =>
    controls.filter((c) => c.target.attach === attach).map((control, i) => ({ control, shape: shape(control), x, y: y + i * line }))
  const onSize = place('size', callout.x, callout.y + 11)
  const surface = controls.filter((c) => c.target.attach === 'surface').map(shape)
  const surfaceWidth = Math.max(0, ...surface.map((f) => f.width))
  const onSurface = place('surface', Math.max(4, front.x + plateWidth / 2 - surfaceWidth / 2), front.y + plateHeight / 2 - (surface.length * line) / 2)

  const locked = (feature: string | undefined, characteristic: string) =>
    part.controls.find((c) => c.target.feature === feature && c.characteristic === characteristic)
  const face = part.datumFeatures.find((d) => part.features.some((f) => f.id === d.feature && f.kind === 'plane'))
  const own = part.datumFeatures.find((d) => d.feature === pattern.id)

  const put = (control: Control | undefined, at: (s: FrameShape) => Vec2): PlacedFrame | undefined => {
    if (!control) return undefined
    const s = shape(control)
    const [x, y] = at(s)
    return { control, shape: s, x, y }
  }
  const outlineFrame = put(locked(outline.id, 'profile-of-a-surface'), (s) => [6, Math.max(callout.y + 11 + line, top - 30 - s.height * 1.8)])
  const profile = outlineFrame && { ...outlineFrame, lead: leadBetween(outlineFrame.x + outlineFrame.shape.width + 14, holes.map(([x]) => x), radius + 6, front.x + front.width - 6) }
  const flatness = put(locked(face?.feature, 'flatness'), (s) =>
    [Math.min(width - s.width - 6, side.x + side.width / 2 - s.width / 2), top + plateHeight + bottom - s.height - 10])

  const frameEnd = callout.y + 11 + onSize.length * line
  const datums: PlateLayout['datums'] = []
  // Usually under the start of the frame, but moved along if a long frame reaches over the profile callout.
  const clearOfProfile = profile ? profile.x + profile.shape.width + 20 : 0
  if (own) datums.push({ letter: own.letter, at: [Math.max(callout.x + 20, clearOfProfile), frameEnd], toward: 'down' })
  if (face) datums.push({ letter: face.letter, at: [pins ? side.x + PIN_HEIGHT * scale : side.x + side.width, side.y + plateHeight / 2], toward: pins ? 'left' : 'right' })

  const boxes: Record<string, Box> = {
    plate: front,
    callout: { x: callout.x, y: callout.y - text, width: calloutWidth, height: text + 6 },
  }
  const frames = [...onSize, ...(profile ? [profile] : []), ...(flatness ? [flatness] : [])]
  for (const { control, shape: s, x, y } of frames) boxes[control.id] = { x, y, width: s.width, height: s.height - 1 }
  // Frames that point at the surface sit over the plate, so they are only kept on the sheet.
  for (const { control, shape: s, x, y } of onSurface) boxes[control.id] = { x, y, width: s.width, height: s.height - 1 }
  for (const { letter, at, toward } of datums) {
    boxes[`datum ${letter}`] = toward === 'down' ? { x: at[0] - 13, y: at[1], width: 26, height: DATUM_SIZE }
      : { x: toward === 'right' ? at[0] : at[0] - DATUM_SIZE, y: at[1] - 13, width: DATUM_SIZE, height: 26 }
  }
  return { width, height, text, scale, pattern, front, side, faceRight: !pins, holes, radius, callout, onSize, onSurface, profile, flatness, datums, boxes }
}
