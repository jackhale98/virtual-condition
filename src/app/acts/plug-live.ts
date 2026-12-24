import {
  axisControls, bendAllowed, controlsOn, type CylinderPattern, type CylinderState, featureBounds, firstSegment, mmcSize, type Part, patternHold, requireFeature,
  type Segment, type SizeLimits, type StraightHold, straightHold, zoneDiameter,
} from '../../engine'
import { axisFrames, bodyLimits } from '../../stage/example'
import type { PlugLook, PlugRest } from '../../stage/plug-scenery'
import { PLUG_FLOAT, plugDrop, type PlugShape } from '../../stage/plug-shape'
import { exampleThickness } from '../../stage/thickness'
import { RIGHT } from '../../stage/view'
import { restFactor } from './plate-body'

/** What the as-made rules are varying. A pin has a shape and two ends. A boss leans, and stands on a plate. */
export type PlugView = 'shape' | 'ends' | 'lean' | 'height' | 'plate' | 'face'

/** The one example part the as-made rules describe. Everything but the size is a share of what the drawing allows. */
export type PlugMade = {
  size: number
  /** How far it bends, for a pin, or leans, for a boss. */
  bend: number
  lean: number
  /** How long a pin or how tall a boss is, from 0 for the least to 1, and how far its end is from square. */
  length: number
  end: number
  /** The plate around a boss: its size and thickness, how far it is off the boss, and how far its face is from flat. */
  plate: number
  thick: number
  off: number
  face: number
}

/** How far a boss that nothing holds upright is shown leaning, in mm on the stage. Only an illustration, since nothing limits it. */
const LOOSE = 7

/** What the locked frames and sizes allow on the rest of the part. In mm. */
export function plugLimits(part: Part, feature: string) {
  const value = (id: string, name: string) => {
    const control = part.features.some((f) => f.id === id) ? controlsOn(part, id).find((c) => c.characteristic === name) : undefined
    return control ? firstSegment(control).value : 0
  }
  const plate = part.features.find((f): f is CylinderPattern => f.id === 'plate' && f.kind === 'cylinders')
  return {
    length: requireFeature(part, feature, 'cylinders').height ?? { min: 0, max: 0 },
    end: value('end', 'perpendicularity'), face: bodyLimits(part).face, off: value('plate', 'position'),
    ...(plate && { plate: plate.size }),
  }
}

/** What the drawing says about the shape of the feature at one size, for the picture, the lens and the words. */
export type PlugHold = {
  straight: StraightHold
  /** How far it may bend at this size. */
  bend: number
  /** The frame that holds a boss upright, and how far it may lean at this size. Absent when nothing does. */
  upright?: { segment: Segment; lean: number; round: boolean } | undefined
  /** The zone that the axis stays in at this size, where a frame gives one. */
  zone?: number | undefined
  /** The perfect cylinder that no legal part gets out of, and what to call it. */
  outer?: { diameter: number; name: string } | undefined
}

export function plugHold(part: Part, feature: string, size: number, boss: boolean): PlugHold {
  const pattern = requireFeature(part, feature, 'cylinders')
  const straight = straightHold(part, feature)
  const bend = bendAllowed(pattern, axisControls(part, feature).filter((c) => c.characteristic === 'straightness'), size)
  if (!boss) {
    const frame = straight.by === 'axis' ? straight.segment : undefined
    return {
      straight, bend, zone: frame && zoneDiameter(pattern, frame, size),
      outer: frame ? featureBounds(pattern, frame).outer : { diameter: mmcSize(pattern), name: 'rule #1' },
    }
  }
  const { position, perpendicularity } = axisFrames(part, feature)
  const { square } = patternHold(part, feature)
  const segment = square === 'no' ? undefined : perpendicularity ?? position
  const zone = segment && zoneDiameter(pattern, segment, size)
  return {
    straight, bend, zone, upright: segment && { segment, lean: zone ?? 0, round: square === 'round' },
    outer: segment && square === 'round' ? featureBounds(pattern, segment).outer : undefined,
  }
}

export type PlugLive = { hold: PlugHold; state: CylinderState; look: PlugLook }

/** The example part where the stage should draw it. `alone` leaves out whatever it goes into. `inside` has it in there already, cut open and against one side. */
export function readPlugLive(part: Part, feature: string, made: PlugMade, view: PlugView, shape: PlugShape, phase: number, { alone = false, inside = false } = {}): PlugLive {
  const { body, show, factor } = shape
  const boss = body.form === 'boss'
  const hold = plugHold(part, feature, made.size, boss)
  const own = !inside && (view === 'shape' || view === 'lean')
  const { foot, far, waits } = plugDrop(body)
  const angle = 0.9 + 0.45 * phase
  // In the views of the locked frames the feature itself is perfect, so that only their errors show.
  const lean = !own || !boss ? 0 : made.lean * (hold.upright ? hold.upright.lean : LOOSE / factor)
  // A zone of two planes holds the lean one way only. The other way it wanders.
  const way = hold.upright && !hold.upright.round ? [Math.cos(angle), 1.6 * Math.sin(angle)] : [Math.cos(angle), Math.sin(angle)]
  const [x, y] = [(way[0] ?? 0) * lean / 2, (way[1] ?? 0) * lean / 2]
  const state: CylinderState = { size: made.size, ends: [[x, y], [-x, -y]], ...(own && !boss && { bow: made.bend * hold.bend }) }
  return {
    hold, state,
    look: {
      shape, angle, axis: own, alone, needs: 0,
      zone: own && hold.zone !== undefined ? show.length(hold.zone) / 2 : undefined,
      envelope: own && hold.outer ? show.radius(hold.outer.diameter) : undefined,
      pose: {
        part: { state, lift: boss || alone || inside ? 0 : foot + far(waits), aside: 0, tip: 0 },
        mate: { opening: shape.opening, lift: boss ? body.thickness + body.length + PLUG_FLOAT.boss : 0, aside: 0 },
        within: inside ? 1 : 0, span: [0, inside ? 1 : 0], follow: 0, slide: inside ? 1 : 0, start: 0, run: 0, fate: 'works', crate: { aside: -1 }, check: 0, clash: 0, cut: inside, view: inside ? 1 : 0, left: 6,
      },
      rest: own || inside ? undefined : restOf(part, feature, made, view, shape),
    },
  }
}

const half = ({ min, max }: SizeLimits) => (max - min) / 2

/** The factor each view of the locked frames and sizes is drawn with. */
export function restFactors(part: Part, feature: string) {
  const limits = plugLimits(part, feature)
  return {
    length: restFactor(2 * half(limits.length)), end: restFactor(limits.end), face: restFactor(limits.face), thick: restFactor(2 * (exampleThickness(part, 0, 0)?.half ?? 0)),
    plate: restFactor(Math.max(limits.plate ? half(limits.plate) : 0, limits.off)),
  }
}

/** The rest of the part, with only the errors that this view is about. */
function restOf(part: Part, feature: string, made: PlugMade, view: PlugView, { body }: PlugShape): PlugRest {
  const limits = plugLimits(part, feature)
  const k = restFactors(part, feature)
  const none: PlugRest = { top: 0, topRoom: 0, tilt: 0, square: 0, face: 0, faceRoom: 0, dish: 0, flat: 0 }
  const room = k.length * half(limits.length)
  if (view === 'ends') return { ...none, top: room * (2 * made.length - 1), topRoom: room, tilt: k.end * made.end * limits.end }
  if (view === 'height') return { ...none, top: room * (2 * made.length - 1), topRoom: room }
  if (view === 'plate' && body.form === 'boss') {
    const by = (k.plate * made.off * limits.off) / 2
    const wide = limits.plate ? k.plate * half(limits.plate) * (2 * made.plate - 1) : 0
    return { ...none, plate: { radius: body.plate + wide / 2, at: [RIGHT[0] * by, RIGHT[1] * by], zone: (k.plate * limits.off) / 2 } }
  }
  const thick = exampleThickness(part, made.thick, made.face * limits.face)
  return { ...none, face: k.thick * (thick?.off ?? 0), faceRoom: k.thick * (thick?.half ?? 0), dish: k.face * made.face * limits.face, flat: k.face * limits.face }
}
