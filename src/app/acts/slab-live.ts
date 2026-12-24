import {
  controlsOn, type CylinderPattern, firstSegment, flatWidth, type Part, plateLike, requireFeature, type Segment, type SizeLimits, slabHold, type SlabFrame, type SlabState, slabFrames, slabRoom,
} from '../../engine'
import type { BuiltRest } from '../../stage/built-scenery'
import type { SlabLook, SlabRest } from '../../stage/slab-scenery'
import { flatAt, lieDown, SLAB, type SlabShape, slabWaits } from '../../stage/slab-shape'
import { RIGHT } from '../../stage/view'
import { builtRest } from './built-rest'
import { type PlateMade, type PlateView, restFactor, USUAL_PLATE } from './plate-body'

/**
 * What the as-made rules are varying: the player's face, the round outside, or the face that a spacer stands on. Of a
 * part made from pieces, its two sides that are datums, or its outline.
 */
export type SlabView = 'face' | 'outside' | 'bottom' | Exclude<PlateView, 'face'>
export const isPlate = (view: SlabView): view is Exclude<PlateView, 'face'> => view === 'sides' || view === 'outline'

/** The one example part the as-made rules describe. Everything but the thickness is a share of what the drawing allows. */
export type SlabMade = PlateMade & { size: number; tilt: number; bow: number; round: number; lean: number; arch: number }
export const USUAL_SLAB: Omit<SlabMade, 'size'> = { tilt: 1, bow: 1, round: 0.5, lean: 1, arch: 1, ...USUAL_PLATE }

/** What the drawing says about the player's face at one thickness, for the picture, the lens and the words. */
export type SlabHeld = {
  /** Whether it still has to fit between two perfect planes at its largest thickness. */
  rule1: boolean
  flat?: Segment | undefined
  middle?: Segment | undefined
  /** Only where it names the face that the part stands on. */
  parallel?: Segment | undefined
  /** How far one side can be above the other, and how far a face with the given tilt can bend. */
  tilt: number
  bow: number
  /** How thick the space is that no legal part gets out of. */
  most: number
}

/** The frames that hold something. A frame with the wrong datums holds nothing yet, and the shop will say why. */
function working(part: Part, feature: string): SlabFrame[] {
  const kinds = new Set(['flatness', 'parallelism'])
  const own: Part = { ...part, controls: part.controls.filter((c) => c.target.feature !== feature || kinds.has(c.characteristic)) }
  return slabFrames(own, feature).filter(({ characteristic, surface, segment: { datums } }) =>
    characteristic === 'flatness' || (surface && datums.length === 1 && datums[0]?.letter === part.seating[0]))
}

export function slabHeld(part: Part, feature: string, made: Pick<SlabMade, 'size' | 'tilt'>): SlabHeld {
  const slab = requireFeature(part, feature, 'slab')
  const frames = working(part, feature)
  const { size } = made
  const standing = slab.from !== undefined
  const tilt = standing ? slabRoom(slab, frames, { size }) : 0
  // A cover is shown with its middle sticking out, so that the gap opens at the rim.
  const bow = slabRoom(slab, frames, { size, tilt: made.tilt * tilt }, standing ? 1 : -1)
  const { rule1, flat, middle } = slabHold(part, feature)
  const parallel = frames.find((f) => f.characteristic === 'parallelism')?.segment
  return { rule1, flat, middle, parallel, tilt, bow, most: slab.size.max + (middle?.value ?? 0) }
}

/** What the locked frames and sizes allow on the rest of the part. In mm. */
export function slabLimits(part: Part, feature: string) {
  const slab = requireFeature(part, feature, 'slab')
  const round = part.features.find((f): f is CylinderPattern => f.kind === 'cylinders')
  const value = (id: string | undefined, name: string) => {
    const control = id === undefined ? undefined : controlsOn(part, id).find((c) => c.characteristic === name)
    return control ? firstSegment(control).value : 0
  }
  return { round: round?.size ?? { min: 0, max: 0 }, lean: value(round?.id, 'perpendicularity'), arch: value(slab.from, 'flatness') }
}

export const slabRestFactors = (part: Part, feature: string) => {
  const { round, lean, arch } = slabLimits(part, feature)
  return { round: restFactor(Math.max((round.max - round.min) / 2, lean)), arch: restFactor(arch) }
}

export type SlabLive = { held: SlabHeld; state: SlabState; look: SlabLook }

const middleOf = ({ min, max }: SizeLimits) => (min + max) / 2

/** The example part where the stage should draw it. `alone` leaves out whatever it is checked against. */
export function readSlabLive(part: Part, feature: string, made: SlabMade, view: SlabView, shape: SlabShape, alone = false): SlabLive {
  const slab = requireFeature(part, feature, 'slab')
  const { body, height, length } = shape
  const cover = body.form === 'cover'
  const own = view === 'face'
  const held = slabHeld(part, feature, made)
  // In the views of the locked frames the player's face is perfect, so that only their errors show.
  const tilt = own ? made.tilt * held.tilt : 0
  const bow = own ? made.bow * held.bow : 0
  const state = plateLike(slab, own ? { size: made.size, tilt, bow: cover ? -bow : bow } : { size: body.thickness })
  const { high } = shape.faces(state)

  const layer = (value: number, middle: number, slope = 0) => {
    const half = length(value) / 2
    return { low: (u: number) => middle + slope * u - half, high: (u: number) => middle + slope * u + half }
  }
  const zone = (): SlabLook['zone'] => {
    const { flat, middle, parallel } = held
    if (parallel) return layer(parallel.value, height((Math.max(...state.face) + Math.min(...state.face)) / 2))
    // The two planes go with the face, wherever it is and however it tilts.
    if (flat) return cover ? layer(flat.value, high - length(flatWidth(state.face)) / 2) : layer(flat.value, height(made.size) + length(bow) / 2, length(tilt) / 2)
    if (!middle) return undefined
    const room = middle.value + (middle.modifier === 'M' ? slab.size.max - made.size : 0)
    return cover ? layer(room, high - (height(made.size) + length(bow)) / 2) : layer(room, (height(made.size) + length(bow) / 2) / 2, length(tilt) / 4)
  }

  return {
    held, state,
    look: {
      shape, alone, zone: own ? zone() : undefined,
      limits: !own ? [] : cover ? [0, height(held.most)] : [height(slab.size.min), height(slab.size.max)],
      pose: {
        part: { state, lift: alone ? 0 : slabWaits(body), aside: 0, tip: 0, flip: 0 }, mate: { lift: cover ? SLAB.above : 0, aside: 0 },
        probe: { aside: 1, raised: 1, at: -1 }, crate: { aside: -1 }, turn: 0, start: 0, run: 0, fate: 'works', mark: 0, band: 0, clash: 0, cut: false, view: 0, left: 6,
      },
      ...(!own && body.pieces && isPlate(view) ? { sides: sidesOf(part, made, view, body.pieces, body.thickness) } : { rest: own ? undefined : restOf(part, feature, made, view, shape) }),
    },
  }
}

const sidesOf = (part: Part, made: SlabMade, view: Exclude<PlateView, 'face'>, pieces: NonNullable<SlabShape['body']['pieces']>, depth: number): BuiltRest =>
  builtRest(part, made, view, { layers: pieces.layers, depth, toStage: lieDown(pieces) })

/** The rest of the part, with only the errors that this view is about. */
function restOf(part: Part, feature: string, made: SlabMade, view: SlabView, { body }: SlabShape): SlabRest {
  const { round, lean, arch } = slabLimits(part, feature)
  const k = slabRestFactors(part, feature)
  if (view === 'bottom') return { radius: body.radius, lean: [0, 0], axis: 0, arch: k.arch * made.arch * arch, flat: k.arch * arch }
  const off = k.round * made.lean * lean
  const size = round.min + made.round * (round.max - round.min)
  return { radius: body.radius + (k.round * (size - middleOf(round))) / 2, lean: [RIGHT[0] * off, RIGHT[1] * off], axis: (k.round * lean) / 2, arch: 0, flat: 0 }
}

/** Two planes at one height each, for a room that is checked against something flat. */
export const between = (low: number, high: number) => ({ low: flatAt(low), high: flatAt(high) })
