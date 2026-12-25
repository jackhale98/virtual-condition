import { controlsOn, datumLetters, findFeature } from '../model/lookup'
import type { Characteristic, Control, Feature, Part, Segment } from '../model/types'

/** The six ways a part can move: slides along x, y, z and turns u, v, w about them. */
export type Freedom = 'x' | 'y' | 'z' | 'u' | 'v' | 'w'

const TURNS: readonly Freedom[] = ['u', 'v', 'w']
const FACE: Record<'x' | 'y' | 'z', Freedom[]> = { x: ['x', 'v', 'w'], y: ['y', 'u', 'w'], z: ['z', 'u', 'v'] }

/** The movements a feature stops when it is used as a datum. */
function stops(feature: Feature): Freedom[] {
  switch (feature.kind) {
    case 'plane': return FACE[feature.normal]
    case 'slab': return FACE.z
    case 'turned': return ['x', 'y', 'u', 'v']
    case 'cylinders': return feature.centers.length > 1 ? ['x', 'y', 'u', 'v', 'w'] : ['x', 'y', 'u', 'v']
    case 'edge':
    case 'cradle': return []
  }
}

export function stoppedBy(part: Part, letters: readonly string[]): Set<Freedom> {
  const features = letters.flatMap((letter) => {
    const datum = part.datumFeatures.find((d) => d.letter === letter)
    const feature = datum && findFeature(part, datum.feature)
    return feature ? [feature] : []
  })
  // Two holes in different places also keep the part from turning about either of them.
  const places = new Set(features.flatMap((f) => (f.kind === 'cylinders' && f.centers.length === 1 ? [f.centers.join()] : [])))
  return new Set([...features.flatMap(stops), ...(places.size > 1 ? ['w' as const] : [])])
}

const LOCATES = new Set<Characteristic>(['position', 'profile-of-a-surface', 'circular-runout', 'total-runout'])
const ORIENTS = new Set<Characteristic>(['perpendicularity', 'parallelism', 'angularity'])

/** Whether a frame measures one hole from a cylinder on the same axis. Turning about that axis then changes nothing. */
function onAxis(part: Part, featureId: string, segment: Segment): boolean {
  const alone = (id: string | undefined) => {
    const feature = id === undefined ? undefined : findFeature(part, id)
    return feature?.kind === 'cylinders' && feature.centers.length === 1 ? feature.centers[0] : undefined
  }
  const own = alone(featureId)
  return own !== undefined && datumLetters(segment).some((letter) => {
    const datum = alone(part.datumFeatures.find((d) => d.letter === letter)?.feature)
    return datum?.[0] === own[0] && datum[1] === own[1]
  })
}

/** Whether the datums in a position frame hold its zones in place, so that the axes are measured from them. */
export function placedBy(part: Part, featureId: string, segment: Segment): boolean {
  const stopped = stoppedBy(part, datumLetters(segment))
  return stopped.has('x') && stopped.has('y') && (stopped.has('w') || onAxis(part, featureId, segment))
}

/** The movements of a feature's tolerance zones that the drawing stops. */
function heldBy(part: Part, controls: readonly Control[]): Set<Freedom> {
  const held = new Set<Freedom>()
  for (const control of controls) {
    for (const segment of control.segments) {
      if (LOCATES.has(control.characteristic) && onAxis(part, control.target.feature, segment)) held.add('w')
      for (const freedom of stoppedBy(part, datumLetters(segment))) {
        if (LOCATES.has(control.characteristic) || (ORIENTS.has(control.characteristic) && TURNS.includes(freedom))) held.add(freedom)
      }
    }
  }
  return held
}

/** The movements that would matter if this feature were left loose. */
export function matters(feature: Feature): Freedom[] {
  switch (feature.kind) {
    case 'plane': return FACE[feature.normal]
    case 'slab': return FACE.z
    case 'turned': return ['x', 'y', 'u', 'v']
    case 'cylinders':
    case 'edge': return ['x', 'y', 'u', 'v', 'w']
    // Sliding along its own axis changes nothing.
    case 'cradle': return ['y', 'z', 'u', 'v', 'w']
  }
}

/**
 * The movements the drawing must stop. Most features need all that matter. A datum feature is where
 * measuring starts, so it only has to be square to the datums that come before it.
 */
function mustHold(part: Part, feature: Feature): Freedom[] {
  const letters = part.datumFeatures.filter((d) => d.feature === feature.id).map((d) => d.letter)
  const place = part.seating.findIndex((entry) => entry.split('-').some((l) => letters.includes(l)))
  const entry = part.seating[place]
  // With nothing else to be measured from it, a round part starts at its own axis. That only has to be square.
  const alone = feature.kind === 'cylinders' && feature.centers.length === 1
    && part.features.every((f) => f.id === feature.id || !matters(f).some((m) => m === 'x' || m === 'y'))
  if (entry === undefined && alone) return ['u', 'v']
  // Features that share a common datum, such as A-B, must be held to it or they do not make one axis.
  if (entry === undefined || entry.includes('-')) return matters(feature)
  const before = stoppedBy(part, part.seating.slice(0, place).flatMap((e) => e.split('-')))
  return matters(feature).filter((f) => TURNS.includes(f) && before.has(f))
}

export type Loose = { feature: string; detail: string }

function describe(free: readonly Freedom[]): string {
  const ways = [
    ['slide', ['x', 'y', 'z']],
    ['tilt', ['u', 'v']],
    ['turn', ['w']],
  ] as const
  const found = ways.filter(([, letters]) => letters.some((l) => (free as readonly string[]).includes(l))).map(([word]) => word)
  return `It could still ${found.join(' or ')}.`
}

/**
 * Everything on the drawing that is not fully controlled.
 *
 * This is the guarantee that an under-controlled part never passes. It starts from every feature and
 * asks what holds it, so a feature nobody thought about is reported rather than missed. Sizes that
 * belong to the whole part, such as its thickness, are asked for by name.
 */
export function findLoose(part: Part): Loose[] {
  return [...part.features.flatMap((feature): Loose[] => {
    const controls = controlsOn(part, feature.id)
    const loose = (detail: string) => [{ feature: feature.id, detail }]

    // The size limits of a thickness hold both of its faces, by Rule #1. A frame can only ask for more.
    if (feature.kind === 'slab') return []

    const isPrimaryFace = feature.kind === 'plane'
      && part.datumFeatures.some((d) => d.feature === feature.id && d.letter === part.seating[0])
    if (isPrimaryFace) {
      if (!controls.some((c) => c.characteristic === 'flatness')) return loose('Nothing controls its flatness.')
      return part.thickness ? [] : loose('Nothing says how thick the part is.')
    }
    // A round primary datum is held in shape by its own size limits, and everything else is measured from it.
    const isPrimaryAxis = feature.kind === 'cylinders' && feature.centers.length === 1
      && part.datumFeatures.some((d) => d.feature === feature.id && d.attach === 'size' && d.letter === part.seating[0])
    if (controls.length === 0 && !isPrimaryAxis) return loose('Nothing on the drawing controls where it is.')

    const held = heldBy(part, controls)
    // How thick or how long a part is says how far apart its two end faces are.
    if (feature.kind === 'plane' && feature.normal === 'z' && part.thickness) held.add('z')
    const free = mustHold(part, feature).filter((f) => !held.has(f))
    if (free.length) return loose(describe(free))

    const isPattern = feature.kind === 'cylinders' && feature.centers.length > 1
    if (isPattern && !controls.some((c) => c.characteristic === 'position')) {
      return loose('Nothing holds its members to each other.')
    }
    if (feature.kind === 'cylinders' && feature.material === 'external' && !feature.height) return loose('Nothing says how far it stands out.')
    if (feature.kind === 'turned' && !feature.length && !modelled(part, feature.id)) return loose('Nothing says how long it is.')
    if (feature.kind === 'plane' && feature.normal === 'z' && !part.thickness) return loose('Nothing says how thick the part is.')
    return []
  }), ...looseLooks(part)]
}

/** Whether the general profile says how long a step of a shaft is, because the model has it. */
const modelled = ({ looks }: Part, id: string): boolean => looks !== undefined && 'steps' in looks && looks.steps.some((s) => s.feature === id)

/** Nothing is judged by what is only drawn, but its general profile still has to say where it is across the part. */
function looseLooks({ looks, ...part }: Part): Loose[] {
  if (!looks || !('general' in looks)) return []
  const held = stoppedBy(part, part.datumFeatures.map((d) => d.letter))
  // The ends of a round part are round themselves, but what stands on one side of it must not turn about its axis.
  if (held.has('x') && held.has('y') && (!('rail' in looks) || held.has('w'))) return []
  return [{ feature: 'rail' in looks ? 'outlets' : 'holes' in looks ? 'holes' : 'steps' in looks ? 'steps' : 'behind' in looks ? looks.behind.kind : 'casing' in looks ? 'casing' : 'ends', detail: 'Nothing on the drawing controls where they are.' }]
}
