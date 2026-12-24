import { parse } from 'yaml'
import type { Part } from '../engine'
import { bossWithBore, housingWithBore, plateAgainstStops } from '../parts/bores'
import { builtPart, housingWithTwoBores } from '../parts/built'
import { roundCover, roundSpacer } from '../parts/discs'
import { CRADLE, moldedHalf } from '../parts/halves'
import { loosePin } from '../parts/pins'
import { plateWithBoss, roundRod } from '../parts/rods'
import { shaftInBearings } from '../parts/shafts'
import { plateWithCurvedEdge, plateWithHolesAt } from '../parts/plates'
import { toControls } from '../puzzle/load'
import type { Answer } from '../puzzle/schema'
import { type BoreExample, type BoresExample, type EdgeExample, type HalvesExample, type HolesExample, type OrderExample, page, type Page, type PlugExample, type RowExample, type ScrewExample, type ShaftExample, type SlabExample } from './schema'

/** Reads a handbook page. Throws with a readable message if anything in it is missing or misspelled. */
export const loadPage = (text: string): Page => page.parse(parse(text))

/** A callout with another value in its position frame, or another modifier in every frame on the size. */
function withModifier({ position, ...rest }: Answer, change: { value?: number; modifier?: 'M' | 'L' | undefined }): Answer {
  const swap = <T extends object>(frame: T): T => ('modifier' in change ? { ...frame, modifier: change.modifier } : frame)
  const { straightness, perpendicularity } = rest
  return {
    ...rest,
    ...(straightness?.attach === 'size' && { straightness: swap(straightness) }),
    ...(perpendicularity && !position && { perpendicularity: swap(perpendicularity) }),
    ...(position && { position: { ...swap(position), ...(change.value !== undefined && { value: change.value }) } }),
  }
}

/** The part with one bore on a page. */
export function boredPart({ bore, callout }: BoreExample, change: { modifier?: 'M' | 'L' | undefined } = {}): Part {
  const controls = toControls(withModifier(callout, change), 'bore')
  return bore.part === 'housing'
    ? housingWithBore({ id: 'housing', size: [90, 70], at: [50, 40], bore: bore.size, controls })
    : bossWithBore({ id: 'nozzle', boss: bore.boss, bore: bore.size, controls })
}

/** The housing with two bores on a page. The first one is datum D. */
export const twoBores = ({ bores, callout }: BoresExample): Part => housingWithTwoBores({ id: 'housing', ...bores, controls: toControls(callout, 'second') })

/** One of the two halves on a page: a block with a groove in it, on a short foot. One hole is behind the groove, and one in the foot. */
export function splitHalf({ halves: { long, wide, thickness, radius }, callout }: HalvesExample): Part {
  const [foot, back] = [16, 16]
  const at = foot + wide / 2
  return moldedHalf({
    id: 'half', thickness, profile: 0.5, half: { barrel: { from: 0, to: back + long, wide, round: 6 }, grip: [[back + 8, foot, 0], [back + 8, 0, 4], [back + long - 8, 0, 4], [back + long - 8, foot, 0]] },
    cradle: { from: back, to: back + long, at, radius }, holes: { at: [[back + long / 2, foot / 2], [back / 2, at]], size: { min: 5, max: 5.05 }, square: 0.05, apart: 0.1 },
    controls: toControls(callout, CRADLE),
  })
}

/** One of the blocks on a page that stand in a row. Nothing on it is the player's but how thick it is. */
export const rowBlock = ({ row: { size }, callout }: RowExample): Part => builtPart({
  id: 'block', thickness: size, profile: 0.6, layers: [{ corners: [[0, 0, 0], [44, 0, 3], [44, 34, 3], [0, 34, 3]], from: 0, to: (size.min + size.max) / 2 }], bores: [], face: toControls(callout, 'face'),
})

/** The plate on a page that is pushed against its stops, with the last two letters of its frame swapped or not. */
export function pushedPlate({ pushed: { plate: [w, h], hole, size }, callout }: OrderExample, swapped = false): Part {
  const { position, ...rest } = callout
  const [first, ...others] = position?.datums ?? []
  const datums = first && swapped ? [first, ...others.toReversed()] : position?.datums ?? []
  return builtPart({
    id: 'plate', thickness: { min: 21.8, max: 22.2 }, profile: 0.6, layers: [{ corners: [[0, 0, 0], [w, 0, 6], [w, h, 6], [0, h, 6]], from: 0, to: 22 }],
    bores: [{ id: 'hole', at: hole, size, controls: toControls({ ...rest, ...(position && { position: { ...position, datums } }) }, 'hole') }],
  })
}

/** The plate with tapped holes on a page, with another tolerance or another height for its zone. */
export function tappedPart({ screws: { thread }, callout }: ScrewExample, change: { value?: number; projected?: number } = {}): Part {
  const { position, count = 1, ...rest } = callout
  const controls = toControls({ ...rest, ...(position && { position: { ...position, ...change } }) }, 'threads')
  return plateAgainstStops({ id: 'base', rect: [0, 70], thickness: { min: 12, max: 12.4 }, statedCount: count, controls }, { thread })
}

/** The rod or the plate with a boss on a page, and the round feature on it. */
export function roundPart({ round: { part, size }, callout }: PlugExample, change: { modifier?: 'M' | 'L' | undefined } = {}): { part: Part; feature: string } {
  const controls = toControls(withModifier(callout, change), part === 'boss' ? 'boss' : 'outside')
  return part === 'boss'
    ? { part: plateWithBoss({ id: 'plate', boss: size, controls }), feature: 'boss' }
    : { part: roundRod({ id: 'rod', size, controls }), feature: 'outside' }
}

/** The cover or the spacer on a page, and the face on it that the page is about. */
export const flatPart = ({ flat: { part, size }, callout }: SlabExample): { part: Part; feature: string } => (part === 'cover'
  ? { part: roundCover({ id: 'cover', size, controls: toControls(callout, 'face') }), feature: 'face' }
  : { part: roundSpacer({ id: 'spacer', size, controls: toControls(callout, 'top') }), feature: 'top' })

/** The plate with holes on a page, with its callout as written unless something in it is changed. */
export function holesPlate(example: HolesExample, change: { count?: number; value?: number; square?: number; modifier?: 'M' | 'L' | undefined } = {}): Part {
  const { perpendicularity, ...rest } = withModifier(example.callout, change)
  const callout = { ...rest, ...(perpendicularity && { perpendicularity: { ...perpendicularity, value: change.square ?? perpendicularity.value } }) }
  return plateWithHolesAt({
    id: 'plate', at: example.holes.at, edge: example.plate, size: example.holes.size,
    statedCount: change.count ?? example.callout.count ?? 1, controls: toControls(callout, 'holes'),
  })
}

/** The plate with a curved edge on a page. `datums` keeps only the first few letters in the frame. */
export function edgePlate(example: EdgeExample, change: { unequal?: number; datums?: number } = {}): Part {
  const { 'profile-of-a-surface': profile, ...rest } = example.callout
  const callout = {
    ...rest,
    ...(profile && { 'profile-of-a-surface': { ...profile, datums: profile.datums.slice(0, change.datums), ...(change.unequal !== undefined && { unequal: change.unequal }) } }),
  }
  return plateWithCurvedEdge({ id: 'plate', ...example.edge, controls: toControls(callout, 'edge') })
}

/** The shaft on a page. `runout` asks for that kind in place of the one in the callout, with the same number. */
export function turnedShaft(example: ShaftExample, runout?: 'circular-runout' | 'total-runout'): Part {
  const { callout } = example
  const frame = callout['circular-runout'] ?? callout['total-runout']
  return shaftInBearings({ id: 'shaft', size: example.shaft.size, controls: toControls(runout && frame ? { [runout]: frame } : callout, 'roller') })
}

/** The part on a page, exactly as written, and the feature on it that the page is about. */
export const exampleOn = ({ example }: Page): { part: Part; feature: string } =>
  'pin' in example ? { part: loosePin(example.pin.size), feature: 'pin' }
    : 'bore' in example ? { part: boredPart(example), feature: 'bore' }
    : 'bores' in example ? { part: twoBores(example), feature: 'second' }
    : 'pushed' in example ? { part: pushedPlate(example), feature: 'hole' }
    : 'halves' in example ? { part: splitHalf(example), feature: CRADLE }
    : 'row' in example ? { part: rowBlock(example), feature: 'face' }
    : 'round' in example ? roundPart(example)
    : 'screws' in example ? { part: tappedPart(example), feature: 'threads' }
    : 'flat' in example ? flatPart(example)
    : 'edge' in example ? { part: edgePlate(example), feature: 'edge' }
    : 'shaft' in example ? { part: turnedShaft(example), feature: 'roller' }
    : { part: holesPlate(example), feature: 'holes' }
