import { controlsOn, findFeature, firstSegment, onlySegment } from '../model/lookup'
import { placedBy } from '../rules/audit'
import type { FeatureState, Part } from '../model/types'
import { type CheckedControl, conforms } from './conform'
import { inspectEdge } from './edge'
import { inspectSlab, type SlabFrame, slabMiss } from './slab'
import { inspectTurned, type RunoutFrame, runoutMiss } from './turned'

export function runoutFrames(part: Part, featureId: string): RunoutFrame[] {
  return controlsOn(part, featureId).map((control) => {
    const { characteristic } = control
    if (characteristic !== 'circular-runout' && characteristic !== 'total-runout') {
      throw new Error(`${characteristic} is not judged on a turned surface yet`)
    }
    return { kind: characteristic === 'circular-runout' ? 'circular' : 'total', value: firstSegment(control).value }
  })
}

export function slabFrames(part: Part, featureId: string): SlabFrame[] {
  return controlsOn(part, featureId).map((control) => {
    const { characteristic } = control
    if (characteristic !== 'flatness' && characteristic !== 'parallelism') throw new Error(`${characteristic} is not judged on a thickness yet`)
    return { characteristic, surface: control.target.attach === 'surface', segment: firstSegment(control) }
  })
}

/** How deep the threads of a part go at least. They go all the way through it. */
export function threadDepth(part: Part): number {
  if (!part.thickness) throw new Error(`${part.id} has threads but no thickness`)
  return part.thickness.min
}

/** The frames on a hole or a pattern, ready to inspect against. */
export function axisControls(part: Part, featureId: string): CheckedControl[] {
  return controlsOn(part, featureId).map((control) => {
    const { characteristic } = control
    const segment = firstSegment(control)
    if (characteristic === 'straightness') return { characteristic, segment, surface: control.target.attach === 'surface' }
    if (characteristic !== 'position' && characteristic !== 'perpendicularity') throw new Error(`${characteristic} is not judged on a pattern yet`)
    const { projected } = segment
    return {
      characteristic, segment, fixed: characteristic === 'position' && placedBy(part, featureId, segment),
      // The thread goes all the way through the part, and the shortest one lets a screw lean the most.
      ...(projected !== undefined && { project: { height: projected, depth: threadDepth(part) } }),
    }
  })
}

/**
 * Of some features that inspection rejected, the one to show the player. Where the miss is a single
 * number, that is the largest miss, because one that is only a hair outside shows nothing. The rest
 * are in the batch's own order.
 */
export function clearestReject(part: Part, featureId: string, states: readonly FeatureState[]): FeatureState | undefined {
  const [first] = states
  if (first?.kind === 'slab') {
    const frames = slabFrames(part, featureId)
    const miss = (state: FeatureState) => (state.kind === 'slab' ? slabMiss(frames, state) : -Infinity)
    return states.reduce((best, state) => (miss(state) > miss(best) ? state : best), first)
  }
  if (first?.kind !== 'turned') return first
  const frames = runoutFrames(part, featureId)
  const miss = (state: FeatureState) => (state.kind === 'turned' ? runoutMiss(frames, state.sections) : -Infinity)
  return states.reduce((best, state) => (miss(state) > miss(best) ? state : best), first)
}

/** Would inspection accept this manufactured feature against the drawing? */
export function inspect(part: Part, featureId: string, state: FeatureState): boolean {
  const feature = findFeature(part, featureId)
  if (feature?.kind === 'cylinders' && state.kind === 'cylinders') {
    return conforms(feature, axisControls(part, featureId), state.cylinders)
  }
  if (feature?.kind === 'edge' && state.kind === 'edge') {
    return inspectEdge(onlySegment(part, featureId, 'profile-of-a-surface'), state.offsets)
  }
  if (feature?.kind === 'turned' && state.kind === 'turned') {
    return inspectTurned(feature, runoutFrames(part, featureId), state.sections)
  }
  if (feature?.kind === 'slab' && state.kind === 'slab') return inspectSlab(feature, slabFrames(part, featureId), state)
  throw new Error(`Cannot inspect ${featureId} on ${part.id} as ${state.kind}`)
}
