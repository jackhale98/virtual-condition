import { controlsOn, findFeature, firstSegment, onlySegment, requireFeature } from '../model/lookup'
import { placedBy } from '../rules/audit'
import { measuredFrom, patternShift, zoneShift } from '../model/measured'
import { behindOf } from '../model/sides'
import type { Control, CylinderPattern, CylinderState, FeatureState, Part, Vec2 } from '../model/types'
import { axisMiss, type CheckedControl, conforms } from './conform'
import { edgeMiss, inspectEdge } from './edge'
import { inspectSlab, sizeMiss, type SlabFrame, slabMiss } from './slab'
import { inspectTurned, type TurnedFrame, turnedMiss } from './turned'

const ON_TURNED: Partial<Record<Control['characteristic'], TurnedFrame['kind']>> = { 'circular-runout': 'circular', 'total-runout': 'total', cylindricity: 'cylindricity' }

export function turnedFrames(part: Part, featureId: string): TurnedFrame[] {
  return controlsOn(part, featureId).map((control) => {
    const kind = ON_TURNED[control.characteristic]
    if (!kind) throw new Error(`${control.characteristic} is not judged on a turned surface yet`)
    return { kind, value: firstSegment(control).value }
  })
}

export function slabFrames(part: Part, featureId: string): SlabFrame[] {
  return controlsOn(part, featureId).map((control) => {
    const { characteristic } = control
    if (characteristic !== 'flatness' && characteristic !== 'parallelism') throw new Error(`${characteristic} is not judged on a thickness yet`)
    return { characteristic, surface: control.target.attach === 'surface', segment: firstSegment(control) }
  })
}

/** How deep the threads of a part go at least. They go all the way through it, unless they say how far. */
export function threadDepth(part: Part, featureId: string): number {
  const feature = findFeature(part, featureId)
  if (feature?.kind === 'cylinders' && feature.deep) return feature.deep.min
  if (!part.thickness) throw new Error(`${part.id} has threads but no thickness`)
  return part.thickness.min
}

/** `behind` is the side that the zone is measured from, where that is not the one the part seats against, and which way out of the part it faces. */
type Frame = CheckedControl & { centers: readonly Vec2[]; measured?: ReturnType<typeof measuredFrom>; behind?: { id: string; out: Vec2 } }

/** The frames on a hole or a pattern as the drawing has them, before anything is made. */
function framesOn(part: Part, featureId: string): Frame[] {
  const { centers } = requireFeature(part, featureId, 'cylinders')
  return controlsOn(part, featureId).map((control) => {
    const { characteristic } = control
    const segment = firstSegment(control)
    if (characteristic === 'straightness') return { centers, characteristic, segment, surface: control.target.attach === 'surface' }
    if (characteristic !== 'position' && characteristic !== 'perpendicularity') throw new Error(`${characteristic} is not judged on a pattern yet`)
    const { projected } = segment
    const measured = characteristic === 'position' ? measuredFrom(part, featureId, segment) : undefined
    const behind = characteristic === 'position' ? behindOf(part, segment.datums.map((d) => d.letter)) : undefined
    return {
      centers, characteristic, segment, fixed: characteristic === 'position' && placedBy(part, featureId, segment), ...(measured && { measured }),
      ...(behind !== undefined && { behind: { id: behind, out: requireFeature(part, behind, 'plane').normal === 'y' ? [0, 1] : [1, 0] } }),
      // The shortest thread lets a screw lean the most.
      ...(projected !== undefined && { project: { height: projected, depth: threadDepth(part, featureId) } }),
    }
  })
}

/**
 * What the frames on one hole or one turned surface come to, however they are written. Two drawings with the same answer here
 * accept the same parts, such as when a datum only stops a movement that another one stops already.
 */
export function meaningOf(part: Part, featureId: string): string {
  const feature = findFeature(part, featureId)
  if (feature?.kind === 'turned') return JSON.stringify([feature.size, turnedFrames(part, featureId)])
  const { size, centers } = requireFeature(part, featureId, 'cylinders')
  return JSON.stringify([size, centers, framesOn(part, featureId).map(({ segment: { datums: _, ...segment }, ...frame }) => ({ ...frame, segment }))])
}

type Others = Readonly<Record<string, CylinderState>>
type MadeSides = Readonly<Record<string, number>>
/** Puts the zone of a hole that is measured from another one, or from a side, where that one was made. */
const placeFrom = (frames: readonly Frame[], others: Others = {}, sides: MadeSides = {}): CheckedControl[] => frames.map(({ measured, behind, centers, ...frame }) => {
  if (behind) {
    const off = sides[behind.id] ?? 0
    const middle: Vec2 = [behind.out[0] * off, behind.out[1] * off]
    return { ...frame, from: [middle, middle] }
  }
  const datum = measured?.by === undefined ? undefined : others[measured.by]
  if (!measured || !datum) return frame
  const from = zoneShift(measured.how, datum)
  return { ...frame, from: centers.length > 1 ? centers.map((c) => patternShift(measured, from, c)) : from }
})

/** The frames on a hole or a pattern, ready to inspect against. `others` are holes it may be measured from, as made. */
export const axisControls = (part: Part, featureId: string, others?: Others): CheckedControl[] => placeFrom(framesOn(part, featureId), others)

/**
 * Of some features that inspection rejected, the one to show the player. Where the miss is a single
 * number, that is the largest miss, because one that is only a hair outside shows nothing. The rest
 * are in the batch's own order.
 */
export function clearestReject(part: Part, featureId: string, states: readonly FeatureState[]): FeatureState | undefined {
  const [first] = states
  if (first?.kind === 'slab') {
    const frames = slabFrames(part, featureId)
    const { size } = requireFeature(part, featureId, 'slab')
    // Without a frame on it, it can only be its size that is wrong.
    const miss = (state: FeatureState) => (state.kind !== 'slab' ? -Infinity : frames.length ? slabMiss(frames, state) : sizeMiss(size, state))
    return states.reduce((best, state) => (miss(state) > miss(best) ? state : best), first)
  }
  if (first?.kind === 'cylinders') {
    const feature = requireFeature(part, featureId, 'cylinders')
    // With several holes there is no one number, as their zones move together.
    if (feature.centers.length > 1) return first
    const own = framesOn(part, featureId)
    const miss = (state: FeatureState) => (state.kind === 'cylinders' ? axisMiss(feature, placeFrom(own, state.others, state.sides), state.cylinders[0]) : -Infinity)
    const clearest = states.reduce((best, state) => (miss(state) > miss(best) ? state : best), first)
    return miss(clearest) > 0 ? clearest : first
  }
  if (first?.kind === 'edge') {
    const frame = onlySegment(part, featureId, 'profile-of-a-surface')
    const miss = (state: FeatureState) => (state.kind === 'edge' ? edgeMiss(frame, state.offsets) : -Infinity)
    return states.reduce((best, state) => (miss(state) > miss(best) ? state : best), first)
  }
  if (first?.kind !== 'turned') return first
  const frames = turnedFrames(part, featureId)
  const miss = (state: FeatureState) => (state.kind === 'turned' ? turnedMiss(frames, state.sections) : -Infinity)
  return states.reduce((best, state) => (miss(state) > miss(best) ? state : best), first)
}

/** Would inspection accept this manufactured feature against the drawing? */
export const inspect = (part: Part, featureId: string, state: FeatureState): boolean => inspector(part, featureId)(state)

/** The same for many made features. The drawing is only read once. */
export function inspector(part: Part, featureId: string): (state: FeatureState) => boolean {
  const feature = findFeature(part, featureId)
  const wrong = (state: FeatureState): never => { throw new Error(`Cannot inspect ${featureId} on ${part.id} as ${state.kind}`) }
  switch (feature?.kind) {
    case 'cylinders': {
      const own = framesOn(part, featureId)
      const locked = new Map<string, [CylinderPattern, CheckedControl[]]>()
      const otherwise = (id: string) => {
        const known = locked.get(id) ?? [requireFeature(part, id, 'cylinders'), axisControls(part, id)]
        locked.set(id, known)
        return known
      }
      return (state) => {
        if (state.kind !== 'cylinders') return wrong(state)
        return Object.entries(state.others ?? {}).every(([id, other]) => conforms(...otherwise(id), [other]))
          && Object.entries(state.sides ?? {}).every(([id, off]) => inspectEdge(onlySegment(part, id, 'profile-of-a-surface'), [off]))
          && conforms(feature, placeFrom(own, state.others, state.sides), state.cylinders)
      }
    }
    case 'edge':
    case 'cradle': {
      const segment = onlySegment(part, featureId, 'profile-of-a-surface')
      return (state) => (state.kind === 'edge' ? inspectEdge(segment, state.offsets) : wrong(state))
    }
    case 'turned': {
      const frames = turnedFrames(part, featureId)
      return (state) => (state.kind === 'turned' ? inspectTurned(feature, frames, state.sections) : wrong(state))
    }
    case 'slab': {
      const frames = slabFrames(part, featureId)
      return (state) => (state.kind === 'slab' ? inspectSlab(feature, frames, state) : wrong(state))
    }
    default: return wrong
  }
}
