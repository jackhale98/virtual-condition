import type { Characteristic, Control, Feature, Part, Segment } from './types'

export function findFeature(part: Part, id: string): Feature | undefined {
  return part.features.find((f) => f.id === id)
}

export function requireFeature<K extends Feature['kind']>(part: Part, id: string, kind: K): Extract<Feature, { kind: K }> {
  const feature = findFeature(part, id)
  if (feature?.kind !== kind) throw new Error(`${part.id} has no ${kind} feature called "${id}"`)
  return feature as Extract<Feature, { kind: K }>
}

export function controlsOn(part: Part, featureId: string): Control[] {
  return part.controls.filter((c) => c.target.feature === featureId)
}

export function firstSegment(control: Control): Segment {
  const segment = control.segments[0]
  if (!segment) throw new Error(`Control ${control.id} has no segments`)
  return segment
}

/** The one frame of this kind on a feature. The drawing checker guarantees there is exactly one. */
export function onlySegment(part: Part, featureId: string, characteristic: Characteristic): Segment {
  const found = controlsOn(part, featureId).filter((c) => c.characteristic === characteristic)
  if (found.length !== 1 || !found[0]) throw new Error(`Expected one ${characteristic} on ${part.id}/${featureId}`)
  return firstSegment(found[0])
}

/** Separate letters in a frame: A-B counts as A and B. */
export function datumLetters(segment: Segment): string[] {
  return segment.datums.flatMap((d) => d.letter.split('-'))
}

export function requirePlayable(part: Part, id: string): Feature {
  const feature = findFeature(part, id)
  if (!feature || feature.kind === 'plane') throw new Error(`${part.id} has no feature called "${id}" to control`)
  return feature
}

export function isRunout(control: Control): boolean {
  return control.characteristic === 'circular-runout' || control.characteristic === 'total-runout'
}
