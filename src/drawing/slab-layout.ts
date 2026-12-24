import { type Control, controlsOn, type Part, type SizeLimits, type Slab, type Vec2 } from '../engine'
import { frameShape } from './cells'
import { formatAbout, formatLimits } from './format'
import { textWidth, wavy } from './glyphs'
import { type Box, DATUM_SIZE, datumBox, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'
import { generalNote, type GeneralNote, generalProfile, type NoteForm } from './note'

/** The part from above, drawn smaller than the rest of the sheet. `share` is how many times. */
export type FaceView = { at: Vec2; radius: number; holes: { at: Vec2; radius: number }[]; share: number; words: string; x: number; y: number }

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
  /** The edges where a wide disc is broken off on both sides, because it is drawn narrower than it is. In pairs. */
  breaks: Vec2[][]
  /** Where there are holes, and room to show them. */
  face: FaceView | undefined
  /** For the holes, which have no callouts of their own. */
  note: GeneralNote | undefined
  /** Leaders, by the name of what they start from. */
  leads: Record<string, Vec2[]>
  datum: PlacedDatum
  /** The middle of a disc with holes, which hangs from the frame under its diameter. */
  axial: PlacedDatum | undefined
  across: PlacedSize
  /** Everything that must stay on the sheet and off the other callouts. */
  boxes: Record<string, Box>
}

const middle = ({ min, max }: SizeLimits) => (min + max) / 2
const LEFT = 46
/** A disc that would be thinner than this is broken off and drawn thicker. */
const [THIN, THICK] = [24, 34] as const
/** A view of the face smaller than this shows nothing. */
const LEAST_FACE = 30
const touch = (a: Box, b: Box, by = 0) => a.x - by < b.x + b.width && b.x < a.x + a.width + by && a.y - by < b.y + b.height && b.y < a.y + a.height + by

/** The thickness of a round cover or spacer that carries the frames, and how wide the part is. */
export function slabOf({ features }: Part): { slab: Slab; diameter: SizeLimits } | undefined {
  const slab = features.find((f) => f.kind === 'slab')
  const round = features.find((f) => f.kind === 'cylinders')
  return slab && round && { slab, diameter: round.size }
}

/** Places the view of a round cover or spacer from the side, and all its callouts, on a sheet of this size in pixels. `sizable` is where the player sets the thickness. */
export function layoutSlab(part: Part, width: number, height: number, sizable = false): SlabLayout {
  const form: NoteForm = width < 440 ? 'narrow' : 'wide'
  const found = slabOf(part)
  const face = part.datumFeatures[0]
  if (!found || !face) throw new Error(`${part.id} is not a cover or a spacer that can be drawn`)
  const { slab, diameter } = found
  const looks = part.looks && 'holes' in part.looks ? part.looks : undefined
  const text = width < 400 ? 15 : 16
  const line = Math.round(text * 1.65)
  const place = (list: readonly Control[], x: number, y: number): PlacedFrame[] => list.map((control, i) => ({ control, shape: frameShape(control, text), x, y: y + i * line }))
  const widest = (list: readonly PlacedFrame[]) => Math.max(0, ...list.map((f) => f.shape.width))

  const controls = controlsOn(part, slab.id)
  const [sized, pointed] = (['size', 'surface'] as const).map((attach) => controls.filter((c) => c.target.attach === attach)) as [Control[], Control[]]
  const limits = sizable ? formatLimits(slab.size) : formatAbout(slab.size)
  const wide = Math.max(textWidth(limits, text + 1), widest(place(sized, 0, 0)))
  // The room for a first frame is kept free beside a view of the face, so that the view stays where it is when the frame comes.
  const ghost = looks !== undefined && !pointed.length
  const surfaceWide = ghost ? 7 * text : widest(place(pointed, 0, 0))
  const onDatum = slab.from === undefined ? [] : controlsOn(part, slab.from)
  const onOutside = part.controls.filter((c) => c.target.feature !== slab.id && !onDatum.includes(c))
  const datumWide = widest(place(onDatum, 0, 0))
  const general = looks && generalNote(generalProfile(looks.general, ...part.datumFeatures.map((d) => d.letter)), text, form)

  // Two frames never change the scale.
  const least = 39 + Math.max(2, controls.length) * line + 8 + line + 14
  const right = Math.max(54, datumWide ? datumWide + 34 : 0)
  // The diameter, its frame, and the letter of a face that is at the bottom.
  const middleDatum = part.datumFeatures.find((d) => d.feature !== face.feature)
  // That letter takes room on a low sheet, so the rows above it stand a little closer.
  const [gap, apart] = middleDatum ? [14, 8] : [16, 10]
  const foot = gap + text + apart + 2 + onOutside.length * line + (middleDatum ? DATUM_SIZE : 0) + 8
  const [long, thick] = [middle(diameter), middle(slab.size)]
  const room = width - LEFT - right
  const whole = Math.min(room / long, (height - least - foot) / thick, 7)
  const broken = looks !== undefined && thick * whole < THIN
  const scale = broken ? Math.max(THIN, Math.min(THICK, height - least - foot)) / thick : Math.max(1.6, whole)
  const [w, h] = [broken ? Math.min(room, 330) : long * scale, thick * scale]
  const spare = Math.max(0, height - least - foot - h)
  // A view of the face goes over the disc, so that one goes to the bottom of the sheet.
  const above = spare * (looks ? 0 : 0.35)
  const top = least + above + spare * (looks ? 1 : 0.2)
  const x = Math.max(LEFT, looks ? LEFT : (width - w + LEFT - right) / 2)
  const box: Box = { x, y: top, width: w, height: h }
  const beside = x - 26

  const callout = { x: beside + 14, y: above + 26, limits }
  const noted = general?.at(width - general.width - 6, 8)
  const onSize = place(sized, callout.x, callout.y + 9)
  const aside = callout.x + wide + 34 + surfaceWide <= (noted ? noted.box.x - 10 : width - 6)
  const surfaceX = aside ? callout.x + wide + 34 : callout.x + 14
  const surfaceY = aside ? callout.y - 14 : callout.y + 9 + sized.length * line + 8
  const onSurface = place(pointed, surfaceX, surfaceY)
  const ends = (onSurface.at(-1)?.y ?? surfaceY) + line
  // Down to the face, clear of the center line.
  const wanted = Math.max(surfaceX + 12, x + 16, Math.min(surfaceX + surfaceWide / 2, x + w * 0.7))
  const [axis, clear] = [x + w / 2, 16]
  const drop = Math.min(x + w - 16, Math.abs(wanted - axis) >= clear ? wanted : axis - clear >= surfaceX + 8 && wanted <= axis ? axis - clear : axis + clear)

  // The face it seats on is at the top of a cover and at the bottom of a spacer.
  const low = slab.from !== undefined
  const level = low ? top + h : top
  const datum: PlacedDatum = { letter: face.letter, at: [x + w + 27, level], toward: 'down' }
  const words = `⌀${formatAbout(diameter)}`
  const across: PlacedSize = { name: 'outside', from: x, to: x + w, at: top + h + gap, text: words, x: x + w / 2 }
  const outsideX = Math.max(6, x + w / 2 - widest(place(onOutside, 0, 0)) / 2)
  const under = place(onOutside, outsideX, across.at + text + apart)
  // The middle of the part is a datum by its diameter, so that letter hangs from the frame under it.
  const last = under.at(-1)
  const axial: PlacedDatum | undefined = middleDatum && last && { letter: middleDatum.letter, at: [last.x + last.shape.width / 2, last.y + last.shape.height], toward: 'down' }
  const beyond = place(onDatum, x + w + 24, level - 14 - onDatum.length * line - 8)
  const first = beyond[0]

  const leads: Record<string, Vec2[]> = {
    callout: [[callout.x - 4, callout.y - text * 0.35], [beside, callout.y - text * 0.35], [beside, top]],
    ...(onSurface[0] && { surface: [[drop, ends], [drop, top]] as Vec2[] }),
    // Down onto the line that carries the face on past the part.
    ...(first && { [first.control.id]: [[x + w + 27, first.y + first.shape.height], [x + w + 27, level]] as Vec2[] }),
  }
  const frameBox = (f: PlacedFrame): Box => ({ x: f.x, y: f.y, width: f.shape.width, height: f.shape.height - 1 })
  const boxes: Record<string, Box> = {
    [slab.id]: box,
    callout: { x: callout.x, y: callout.y - text, width: textWidth(limits, text + 1), height: text + 6 },
    ...Object.fromEntries([...onSize, ...onSurface, ...under, ...beyond].map((f) => [f.control.id, frameBox(f)] as const)),
    [`datum ${face.letter}`]: datumBox(datum),
    ...(axial && { [`datum ${axial.letter}`]: datumBox(axial) }),
    outside: { x: across.x - textWidth(words, text) / 2, y: across.at + 3, width: textWidth(words, text), height: text + 5 },
    ...(noted && { note: noted.box }),
  }

  // Broken off on both sides of the middle, clear of the leader that comes down on the face.
  const spots = [0.24, 0.31, 0.38].find((u) => [axis - u * w, axis + u * w].every((at) => !onSurface.length || Math.abs(at - drop) > 20)) ?? 0.24
  const breaks = !broken ? [] : [axis - spots * w, axis + spots * w].flatMap((at) => [at - 5, at + 5].map((u) => wavy([u, top - 1], [u, top + h + 1], 3)))
  const lines = [...Object.values(leads).flatMap((points) => points.slice(1).map(([bx, by], i): Box => { const [ax, ay] = points[i] as Vec2; return { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(ax - bx), height: Math.abs(ay - by) } }))]
  // What the view has to stay clear of: the center line of the part too, and the place of a frame that is still to come.
  const others: Box[] = [...lines, { x: axis, y: top - 12, width: 0, height: 0 }, ...(ghost ? [{ x: surfaceX, y: surfaceY, width: surfaceWide, height: line }, { x: drop, y: ends, width: 0, height: top - ends }] : [])]
  const view = looks && placeFace([callout.x, 8, width - 10, top - 20], [...Object.values(boxes), ...others], (long / 2) * scale, text)
  if (view) boxes.face = view.box
  return {
    text, scale, own: { id: slab.id, box }, callout, onSize, onSurface, locked: [...under, ...beyond], beside, past: x + w + 38, breaks, note: noted?.note, leads, datum, axial, across, boxes,
    face: view && { ...view.face, holes: looks.holes.map(({ at: [u, v], radius }) => ({ at: [view.face.at[0] + (u * scale) / view.face.share, view.face.at[1] - (v * scale) / view.face.share], radius: (radius * scale) / view.face.share })) },
  }
}

/** The largest view of the face, a whole number of times smaller than the rest, that stays clear of everything else. */
function placeFace([x0, y0, x1, y1]: readonly [number, number, number, number], taken: readonly Box[], radius: number, text: number): { face: Omit<FaceView, 'holes'>; box: Box } | undefined {
  const row = text + 5
  for (let share = 2; radius / share >= LEAST_FACE; share++) {
    const r = radius / share
    const words = `FACE, 1:${share}`
    const wide = Math.max(2 * r, textWidth(words, 13))
    for (let y = y1 - 2 * r - row; y >= y0; y -= 6) for (let x = x1 - wide; x >= x0; x -= 8) {
      const box: Box = { x, y, width: wide, height: 2 * r + row }
      if (taken.some((b) => touch(b, box, 12))) continue
      return { face: { at: [x + wide / 2, y + r], radius: r, share, words, x: x + wide / 2, y: y + 2 * r + row - 4 }, box }
    }
  }
  return undefined
}
