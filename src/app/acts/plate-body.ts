import { controlsOn, firstSegment, type Part, type Vec2 } from '../../engine'
import { bodyLimits } from '../../stage/example'
import type { PlateRest } from '../../stage/plate-rest'
import type { Shell } from '../../stage/scenery'
import type { Point3 } from '../../stage/stage'
import { exampleThickness } from '../../stage/thickness'
import type { Note } from '../words'
import { sidesNote } from './edge-words'
import { bodyNotes } from './holes-words'
import { thicknessSlider } from './thickness'
import type { CloseUp } from './director'
import type { Slider } from './types'

/*
 * What a flat part measured from its face and two of its sides has in common with every other: the
 * locked frames on its face, on the two sides that are datums, and around the outline. Any act whose
 * part is one of these gets those views from here.
 */

export type PlateView = 'face' | 'sides' | 'outline'

/** Everything is a share of what the drawing allows. */
export type PlateMade = {
  /** How far the face bows, from 0 to 1. */
  face: number
  /** From 0 for the thinnest to 1. */
  thick: number
  /** How far each side that is a datum leans, from 0 for square to 1. */
  long: number
  end: number
  /** Where the free sides are, from -1 for furthest in to 1. */
  outline: number
}
export const USUAL_PLATE: PlateMade = { face: 1, thick: 0.5, long: 1, end: 1, outline: 0 }

/** `long` is the letter of the side along x, and `end` of the one along y. */
export type PlateLetters = Readonly<Partial<Record<'face' | 'long' | 'end', string>>>

const FACTORS = [100, 50, 20, 10, 5, 2, 1]
/** Nothing else is drawn beside these errors, so each can have a factor that suits it. */
export const restFactor = (limit: number): number => FACTORS.find((k) => k * limit <= 5 + 1e-9) ?? 1

export const valueOn = (part: Part, feature: string | undefined, name: string): number => {
  const control = feature === undefined ? undefined : controlsOn(part, feature).find((c) => c.characteristic === name)
  return control ? firstSegment(control).value : 0
}

/** What the locked frames allow on the part. In mm. */
export function plateLimits(part: Part) {
  const side = (normal: 'x' | 'y') => part.features.find((f) => f.kind === 'plane' && f.normal === normal)?.id
  return { ...bodyLimits(part), long: valueOn(part, side('y'), 'perpendicularity'), end: valueOn(part, side('x'), 'perpendicularity') }
}

/** The part with only the errors that this view is about. `turn` puts a direction on the drawing onto the stage. */
export function plateRest(part: Part, [w, h]: Vec2, made: PlateMade, view: PlateView, turn: (p: Vec2) => Vec2): PlateRest {
  const limits = plateLimits(part)
  const none: PlateRest = { top: 0, room: 0, form: 0, limit: 0, zones: [] }
  const stage = ([x, y]: Vec2): Vec2 => turn([x - w / 2, y - h / 2])
  /** The outline with its two datum sides moved in and its two free sides moved out. */
  const outline = (long: number, end: number, out: number): Vec2[] => ([[end, long], [w + out, long], [w + out, h + out], [end, h + out]] as Vec2[]).map(stage)
  if (view === 'face') {
    const thick = exampleThickness(part, made.thick, made.face * limits.face)
    const [k, kThick] = [restFactor(limits.face), restFactor(2 * (thick?.half ?? 0))]
    return { ...none, form: k * made.face * limits.face, limit: k * limits.face, top: kThick * (thick?.off ?? 0), room: kThick * (thick?.half ?? 0) }
  }
  if (view === 'sides') {
    const [long, end] = [restFactor(limits.long) * limits.long, restFactor(limits.end) * limits.end]
    const shell = (outer: Vec2[], inner: Vec2[]): Shell => ({ outer: outer.map(stage), inner: inner.map(stage), closed: false })
    return {
      ...none, outline: { top: outline(made.long * long, made.end * end, 0), under: outline(0, 0, 0) },
      zones: [shell([[0, 0], [w, 0]], [[0, long], [w, long]]), shell([[0, 0], [0, h]], [[end, 0], [end, h]])],
    }
  }
  const k = restFactor(limits.outside + limits.inside)
  const [out, inside] = [k * limits.outside, k * limits.inside]
  const free = (by: number): Vec2[] => ([[w + by, 0], [w + by, h + by], [0, h + by]] as Vec2[]).map(stage)
  return { ...none, outline: { top: outline(0, 0, made.outline * (made.outline > 0 ? out : inside)) }, zones: [{ outer: free(out), inner: free(-inside), closed: false }] }
}

/** One rule for a share of a limit, with the distance it stands for. */
export function shareSlider(key: string, label: string, value: number, limit: number, ends: [string, string], unit: string): Slider {
  return { key, label, value, min: 0, max: 1, step: 0.02, ends, spoken: `${(value * limit).toFixed(3)} millimetres ${unit}`, readout: (value * limit).toFixed(3) }
}

export function plateSliders(view: PlateView, part: Part, made: PlateMade, letters: PlateLetters, small: boolean): Slider[] {
  const limits = plateLimits(part)
  const name = (short: string) => (small ? short : `${short}, as made`)
  const most = small ? 'most' : 'most allowed'
  if (view === 'face') {
    return [
      shareSlider('face', name(`Face ${letters.face ?? ''}`), made.face, limits.face, ['flat', small ? 'bowed' : most], 'from flat'),
      ...thicknessSlider(part, made.thick, made.face * limits.face, name('Thickness'), small),
    ]
  }
  if (view === 'sides') return (['long', 'end'] as const).toSorted((a, b) => (letters[a] ?? '').localeCompare(letters[b] ?? '')).map((key) => shareSlider(key, name(`Side ${letters[key] ?? ''}`), made[key], limits[key], ['square', most], 'from square'))
  const out = made.outline * (made.outline > 0 ? limits.outside : limits.inside)
  const words = Math.abs(out) < 5e-3 ? 'as drawn' : `${Math.abs(out).toFixed(2)} ${out > 0 ? 'out' : 'in'}`
  return [{ key: 'outline', label: name('Outline'), value: made.outline, min: -1, max: 1, step: 0.02, ends: ['smallest', 'largest'], spoken: words, readout: words }]
}

export const plateNotes = (part: Part, view: PlateView, { face = '', long = '', end = '' }: PlateLetters): Note[] =>
  (view === 'sides' ? [sidesNote(plateLimits(part), { x: end, y: long, z: face })] : bodyNotes(part, view))

/** Where the lens looks in one of these views. `on` puts a place on the drawing onto the stage, on top of the plate or on the face it seats on. */
export function plateCloseUps(view: PlateView, [w, h]: Vec2, { face = '', long = '', end = '' }: PlateLetters, on: (p: Vec2, at: 'top' | 'seat') => Point3): CloseUp[] {
  switch (view) {
    case 'sides': return [
      { name: `Side ${long}`, where: `one end of side ${long}`, at: on([w, 0], 'top'), slider: 'long' },
      { name: `Side ${end}`, where: `one end of side ${end}`, at: on([0, h], 'top'), slider: 'end' },
    ]
    case 'face': return [
      { name: `Face ${face}`, where: `the edge of face ${face}`, at: on([w, h / 2], 'seat'), slider: 'face' },
      { name: 'Thickness', where: 'the corner of the plate', at: on([w, h], 'top'), slider: 'thick' },
    ]
    case 'outline': return [
      { name: 'Outline', where: 'the corner of the outline', at: on([w, h], 'top'), slider: 'outline' },
      { name: 'Outline', where: 'the side of the outline', at: on([w, h / 2], 'top'), slider: 'outline' },
    ]
  }
}

/** The tabs for these views, and which of them a locked frame is about. */
export const plateViews = ({ face = '', long = '', end = '' }: PlateLetters): [PlateView, string][] => [['face', `Face ${face}`], ['sides', `Sides ${[long, end].sort().join(', ')}`], ['outline', 'Outline']]
export const plateViewOf = (frame: string): PlateView => (frame === 'flatness' ? 'face' : frame === 'perpendicularity' ? 'sides' : 'outline')

export const plateScale = (part: Part, view: PlateView): string => plateScaleOf(view, plateLimits(part), part)

export function plateScaleOf(view: PlateView, { face, long = 0, end = 0, outside, inside }: { face: number; long?: number; end?: number; outside: number; inside: number }, part: Part): string {
  switch (view) {
    case 'face': return `Face drawn ${restFactor(face)}× larger, thickness ${restFactor(2 * (exampleThickness(part, 0, 0)?.half ?? 0))}×.`
    case 'sides': return `Sides drawn ${restFactor(Math.max(long, end))}× larger.`
    case 'outline': return `Outline drawn ${restFactor(outside + inside)}× larger.`
  }
}
