import { parse } from 'yaml'
import type { Part, Requirement, Studs } from '../engine'
import { bossWithBore, housingWithBore, plateAgainstStops, threadSize } from '../parts/bores'
import { builtPart, housingWithTwoBores } from '../parts/built'
import { roundCover, roundSpacer } from '../parts/discs'
import { roundFlange } from '../parts/flanges'
import { CRADLE, moldedHalf } from '../parts/halves'
import { roundHousing } from '../parts/housings'
import { loosePin } from '../parts/pins'
import { plateWithBoss, roundRod } from '../parts/rods'
import { shaftInBearings, steppedShaft } from '../parts/shafts'
import { FRONT, REAR, wingPanel } from '../parts/skins'
import { plateWithCurvedEdge, plateWithHolesAt } from '../parts/plates'
import { toControls } from '../puzzle/load'
import type { Answer } from '../puzzle/schema'
import { type BoreExample, type BoresExample, type EdgeExample, type GapExample, type HalvesExample, type HolesExample, type LoweredExample, type OrderExample, page, type Page, type PlugExample, type RowExample, type ScrewExample, type ShaftExample, type SkinExample, type SlabExample } from './schema'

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

/** The flange on a page that studs stand in, the cover that comes down over them, and the studs. Datum D is the outside of the flange. */
export function loweredParts({ lowered: { thread, stands, opening, outside, lip }, callout }: LoweredExample): { flange: Part; cover: Part; studs: Studs } {
  const about = (size: number, by: number) => ({ min: size - by, max: size + by })
  const shared = { index: { on: 256, size: { min: 10, max: 10.05 }, deep: about(16, 1), position: 0.2 }, profile: 1.5 }
  const circle = { on: 320, places: callout.count ?? 1, statedCount: callout.count ?? 1 }
  return {
    flange: roundFlange({
      ...shared, id: 'flange', thickness: about(80, 0.5), outside: { size: about(400, 0.5), position: outside, datum: 'D' }, middle: { bore: { min: 230, max: 230.1 }, square: 0.1 },
      pattern: { ...circle, id: 'threads', thread, deep: about(41, 1), controls: toControls(callout, 'threads') }, behind: { kind: 'shell', across: 290 },
    }),
    cover: roundFlange({
      ...shared, id: 'cover', thickness: about(50, 0.5), outside: { size: about(400, 0.5), position: 2 }, middle: { lip: { min: 229.5, max: 229.6 }, high: { min: lip - 0.5, max: lip }, square: 0.1 },
      pattern: { ...circle, id: 'holes', size: about(opening + 0.6, 0.1), controls: toControls({ position: { value: 0.5, modifier: 'M', attach: 'size', datums: ['A', 'B', 'C'].map((letter) => ({ letter })) } }, 'holes') }, behind: { kind: 'dome', across: 270, inside: 200 },
    }),
    studs: { size: threadSize(thread), stands: { min: stands - 1, max: stands } },
  }
}

/** The three parts of the small pump on a page, and the gap in it. The callout is on the opening of its cover, and nothing but that and the wheel is off. */
export function pumpParts({ gap: { wheel, opening, runout, room }, callout }: GapExample, change: { modifier?: 'M' | 'L' | undefined } = {}): { rotor: Part; body: Part; cover: Part; need: Extract<Requirement, { type: 'keeps-gap' }> } {
  const close = (size: number) => ({ min: size - 0.005, max: size + 0.005 })
  const about = (size: number) => ({ min: size - 0.1, max: size + 0.1 })
  /** Everything grows with the wheel. */
  const k = wheel / 40
  const square = (feature: string) => toControls({ perpendicularity: { value: 0.02, attach: 'size', datums: [{ letter: 'A' }] } }, feature)
  const placed = (feature: string, value: number) => toControls({ position: { value, attach: 'size', datums: ['A', 'B'].map((letter) => ({ letter })) } }, feature)
  return {
    rotor: steppedShaft({
      id: 'rotor', profile: 0.4, journals: { size: close(9 * k), long: 8 * k, runout: 0.005 }, steps: [{ across: 8 * k, long: 14 * k }],
      beyond: {
        left: [{ across: 36 * k, long: 6 * k, blades: true }, { across: [36 * k, 48 * k], long: 6 * k, blades: true }, { across: 48 * k, long: 3 * k }, { across: 14 * k, long: 12 * k }],
        right: [{ across: 8 * k, long: 12 * k }, { across: 54 * k, long: 3 * k }, { across: [54 * k, wheel], long: 7 * k, blades: true }, { id: 'wheel', size: close(wheel), long: 11 * k, blades: true }, { across: 12 * k, long: 6 * k }],
      },
      controls: toControls({ 'circular-runout': { value: runout, attach: 'surface', datums: [{ letter: 'A-B' }] } }, 'wheel'),
    }),
    body: roundHousing({
      id: 'body', profile: 0.8, from: -5 * k, length: about(40 * k), seat: { value: 0.02, to: 'C' },
      outside: [{ to: 0, id: 'pilot', size: close(50 * k), letter: 'B' }, { to: 8 * k, across: 66 * k }, { to: 32 * k, across: 44 * k }, { to: 40 * k, across: 86 * k }, { to: 45 * k, id: 'spigot', size: close(74 * k) }],
      inside: [{ to: 6 * k, across: 14 * k }, { to: 45 * k, id: 'bore', size: close(13 * k), letter: 'C' }], controls: [...square('pilot'), ...placed('bore', 0.2), ...placed('spigot', 0.2)],
    }),
    cover: roundHousing({
      id: 'cover', profile: 0.8, from: 0, length: about(40 * k),
      outside: [{ to: 5 * k, across: 88 * k }, { to: 13 * k, across: 80 * k }, { to: 31 * k, across: [70 * k, 54 * k] }, { to: 40 * k, id: 'inlet', size: about(53 * k), letter: 'C' }],
      inside: [{ to: 6 * k, id: 'register', size: close(74 * k), letter: 'B' }, { to: 12.5 * k, across: 70 * k }, { to: 18 * k, across: [58 * k, opening.min] }, { to: 29 * k, id: 'opening', size: opening }, { to: 40 * k, across: [opening.min, 48 * k] }],
      scroll: { inside: 33 * k, low: 7 * k, size: [8 * k, 12 * k], wall: 3.5 * k }, controls: [...square('register'), ...placed('inlet', 0.4), ...toControls(withModifier(callout, change), 'opening')],
    }),
    need: { type: 'keeps-gap', turns: { part: 'rotor', feature: 'wheel', play: 0 }, through: [{ part: 'body', from: 'bore', to: 'spigot' }, { part: 'cover', from: 'register', to: 'opening' }], from: room.min, to: room.max },
  }
}

/** The panel on a page whose skin has two stretches, which meet where the callouts say or somewhere else. */
export const skinPanel = ({ skin: { long, wide, radius, crest, meets }, callout, next }: SkinExample, at = meets): Part => wingPanel({
  id: 'panel', shape: { long, radius, crest, meets: at, holes: { size: 6, at: [] } }, wide, general: 0.6, controls: [...toControls(callout, FRONT), ...toControls(next, REAR)],
})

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
    : 'lowered' in example ? { part: loweredParts(example).flange, feature: 'threads' }
    : 'gap' in example ? { part: pumpParts(example).cover, feature: 'opening' }
    : 'skin' in example ? { part: skinPanel(example), feature: FRONT }
    : 'round' in example ? roundPart(example)
    : 'screws' in example ? { part: tappedPart(example), feature: 'threads' }
    : 'flat' in example ? flatPart(example)
    : 'edge' in example ? { part: edgePlate(example), feature: 'edge' }
    : 'shaft' in example ? { part: turnedShaft(example), feature: 'roller' }
    : { part: holesPlate(example), feature: 'holes' }
