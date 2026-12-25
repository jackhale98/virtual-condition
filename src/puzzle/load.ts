import { parse } from 'yaml'
import { profileZone, shellWorks } from '../engine'
import type { BatchSpec, ChainLink, Characteristic, Control, CylinderPattern, Features, Layer, Opening, Owned, Part, PlanarFace, Problem, Requirement, Segment, SizeLimits, Turned, Vec2 } from '../engine'
import { bossWithBore, housingWithBore, plateAgainstStops } from '../parts/bores'
import { builtPart, cutAcross, layersOf, openingsOf, outlineOf } from '../parts/built'
import { halfOf, moldedHalf } from '../parts/halves'
import { roundHousing } from '../parts/housings'
import { aileronKit, bucketKit, dieselKit, discBrakeKit, elevatorKit, engineKit, feedPumpKit, inAir, isKit, laserPrinterKit, type Machine, moduleKit, reactorKit, reactorVesselKit, turbochargerKit } from '../parts/machines'
import { roundCover, roundSpacer } from '../parts/discs'
import { roundFlange, vesselOf } from '../parts/flanges'
import { plateWithCurvedEdge, plateWithHoles, plateWithPins } from '../parts/plates'
import { pressureRail, railOf } from '../parts/rails'
import { plateWithBoss, roundRod } from '../parts/rods'
import { shaftInBearings, steppedOf, steppedShaft } from '../parts/shafts'
import { FRONT, REAR, skinOf, wingOpening, wingPanel } from '../parts/skins'
import { turboOf } from '../parts/turbo'
import { drawnOn, featuresOf } from './answers'
import { type Answer, type Drawn, framesOf, type Own, type PuzzleFile, readFile } from './schema'

export type Puzzle = Pick<PuzzleFile, 'id' | 'title' | 'teaches' | 'brief' | 'hints'> & {
  /** What the player has to work with, on whichever of their features. */
  player: { tools: Own['tools']; sets_size?: boolean | undefined; only?: 'datums' | undefined }
  /** The same for each of their features by itself, and the part that it is on. */
  own: readonly Own[]
  reference: Drawn
  expect: readonly (Omit<PuzzleFile['expect'][number], 'answer'> & { answer: Drawn })[]
  problem: Problem
  names: Names
  /** What the part works in, where that has a sheet of its own. */
  machine?: Machine
  /** What a colleague has already drawn, where the player does not start from a blank callout. */
  startsFrom?: Drawn
  /** Halves that were turned down by that drawing: how far the groove of each is outside its true profile, or inside when negative. */
  rejects?: readonly number[]
  /** Finished drawings to choose from, where the player draws nothing. One of them is the reference. */
  quotes?: readonly Quote[]
}

/** A callout that a shop offers to work to, and the name of that shop. */
export type Quote = { from: string; answer: Drawn }

/** What to call things when talking about this puzzle: the player's part, and the pin it goes over, the part it must match or what it turns against. */
export type Names = { part: string; mate: string }

const ROUND: readonly Characteristic[] = ['position', 'perpendicularity', 'concentricity']

/** How a frame is normally drawn, so that puzzle files only mention what is unusual. */
export function usualForm(characteristic: Characteristic): { diameter: boolean; attach: 'size' | 'surface' } {
  return ROUND.includes(characteristic) ? { diameter: true, attach: 'size' } : { diameter: false, attach: 'surface' }
}

export function toControls(answer: Answer, feature: string): Control[] {
  // The frame that places a feature goes above the one that only refines it.
  const inOrder = framesOf(answer).sort(([a], [b]) => Number(b === 'position') - Number(a === 'position'))
  return inOrder.map(([characteristic, frame]) => {
    const usual = usualForm(characteristic)
    const { attach = usual.attach, diameter = usual.diameter, modifier, unequal, projected, value, datums } = frame
    const segment: Segment = {
      value, diameter, datums,
      ...(modifier !== undefined && { modifier }),
      ...(unequal !== undefined && { unequal }),
      ...(projected !== undefined && { projected }),
    }
    return { id: `${characteristic}-${feature}`, characteristic, target: { feature, attach }, segments: [segment], composite: false }
  })
}

/** The frames on one length of something turned, where that has a name. */
const controlsOf = (step: { called: string; controls?: Answer | undefined } | { across: unknown }): Control[] => ('called' in step ? toControls(step.controls ?? {}, step.called) : [])

function buildPart(id: string, spec: PuzzleFile['parts'][string]): Part {
  switch (spec.use) {
    case 'built': {
      const { thickness, letters, layers, profile, openings, face, behind } = spec
      const top = (thickness.min + thickness.max) / 2
      return builtPart({
        id, thickness, letters, behind, profile, layers: layers.map((l) => ({ ...l, to: l.to ?? top })),
        bores: Object.entries(spec.bores).map(([bore, { at, size, datum, controls }]) => ({ id: bore, at, size, datum, controls: toControls(controls ?? {}, bore) })),
        openings: openings?.map(({ size, to = top, ...o }) => ({ ...o, radius: size / 2, to })), face: face && toControls(face.controls ?? {}, 'face'),
      })
    }
    case 'plate-with-pins':
    case 'plate-with-holes': {
      const [build, feature, callout] = spec.use === 'plate-with-pins'
        ? [plateWithPins, 'pins', spec.pins] as const
        : [plateWithHoles, 'holes', spec.holes] as const
      // A callout with no count covers only the feature it points to.
      const { size, count = 1, controls = {} } = callout
      return build({ id, ...spec.layout, size, statedCount: count, controls: toControls(controls, feature) })
    }
    case 'plate-against-stops': {
      const { size, count = 1, controls = {} } = spec.holes
      return plateAgainstStops({ id, ...spec.layout, statedCount: count, controls: toControls(controls, 'holes') }, { size })
    }
    case 'plate-with-threads': {
      const { thread, count = 1, controls = {} } = spec.threads
      return plateAgainstStops({ id, ...spec.layout, statedCount: count, controls: toControls(controls, 'threads') }, { thread })
    }
    case 'round-flange': {
      const { use: _, outside, circle, index, threads, holes, ...rest } = spec
      const { count = 1, controls = {} } = threads ?? holes ?? {}
      const feature = threads ? 'threads' : 'holes'
      const cut = threads ? { thread: threads.thread, deep: threads.deep } : holes
      if (!cut) throw new Error(`${id} has no holes`)
      return roundFlange({ id, ...rest, outside, index, pattern: { id: feature, ...circle, statedCount: count, controls: toControls(controls, feature), ...('thread' in cut ? cut : { size: cut.size }) } })
    }
    case 'plate-with-curved-edge':
      return plateWithCurvedEdge({ id, ...spec.layout, controls: toControls(spec.edge.controls ?? {}, 'edge') })
    case 'housing-with-bore':
      return housingWithBore({ id, ...spec.layout, bore: spec.bore.size, controls: toControls(spec.bore.controls ?? {}, 'bore') })
    case 'boss-with-bore':
      return bossWithBore({ id, layout: spec.layout, boss: spec.boss.size, bore: spec.bore.size, controls: toControls(spec.bore.controls ?? {}, 'bore') })
    case 'round-rod':
      // The ends are only drawn, so nothing else would notice one that can't follow the rod into its hole.
      if (widest(spec.ends?.foot) > spec.rod.size.max / 2) throw new Error(`The foot of ${id} goes in first, so it can't be wider than the rest of it`)
      return roundRod({ id, size: spec.rod.size, length: spec.length, ends: spec.ends, controls: toControls(spec.rod.controls ?? {}, 'outside') })
    case 'plate-with-boss':
      return plateWithBoss({ id, boss: spec.boss.size, controls: toControls(spec.boss.controls ?? {}, 'boss') })
    case 'round-cover':
      return roundCover({ id, size: spec.face.size, controls: toControls(spec.face.controls ?? {}, 'face') })
    case 'round-spacer':
      return roundSpacer({ id, size: spec.top.size, across: spec.across, holes: spec.holes, controls: toControls(spec.top.controls ?? {}, 'top') })
    case 'molded-half': {
      const { thickness, profile, barrel, grip, holes, cradle: { controls = {}, ...cradle } } = spec
      return moldedHalf({ id, thickness, profile, half: { barrel, grip }, cradle, holes, controls: toControls(controls, 'cradle') })
    }
    case 'pressure-rail': {
      const { outside, length, profile, feet, outlets, bore } = spec
      return pressureRail({ id, outside, length, profile, feet, outlets, bore: bore.size, controls: toControls(bore.controls ?? {}, 'bore') })
    }
    case 'wing-skin': {
      const { wide, profile, opening, front, rear, long, radius, crest, meets, holes } = spec
      const recipe = { id, wide, general: profile, shape: { long, radius, crest, meets, holes }, controls: [...toControls(front.controls ?? {}, FRONT), ...toControls(rear.controls ?? {}, REAR)] }
      return opening ? wingOpening({ ...recipe, ...opening }) : wingPanel(recipe)
    }
    case 'stepped-shaft': {
      const { profile, journals, steps, beyond: { left = [], right = [] } = {} } = spec
      const lengths = (list: typeof steps) => list.map((s) => ('called' in s ? { id: s.called, size: s.size, long: s.long, blades: s.blades } : s))
      return steppedShaft({
        id, profile, journals, steps: lengths(steps), beyond: { left: lengths(left), right: lengths(right) },
        controls: [...left, ...steps, ...right].flatMap(controlsOf),
      })
    }
    case 'round-housing': {
      const { profile, from = 0, length, seat, outside, inside, scroll } = spec
      const lengths = (list: typeof outside) => list.map((s) => ('called' in s ? { to: s.to, id: s.called, size: s.size, letter: s.datum } : s))
      return roundHousing({
        id, profile, from, length, seat: seat && { value: seat.square, to: seat.to }, outside: lengths(outside), inside: lengths(inside), scroll,
        controls: [...outside, ...inside].flatMap(controlsOf),
      })
    }
    case 'shaft-in-bearings':
      return shaftInBearings({ id, size: spec.roller.size, controls: toControls(spec.roller.controls ?? {}, 'roller') })
  }
}

/** A link of a row. A side goes by its datum letter in the file, and by its feature everywhere else. */
function toLink(spec: Extract<PuzzleFile['must_hold'][number], { leaves_room: unknown }>['leaves_room']['less'][number], parts: readonly Part[], gives: boolean): ChainLink {
  const { part, times } = spec
  const own = parts.find((p) => p.id === part)
  if (!own) throw new Error(`There is no part called "${part}" to go in the row`)
  if ('across' in spec) return { part, across: spec.across, times, gives }
  const to = own.features.find((f) => f.id === spec.to)?.id ?? own.datumFeatures.find((d) => d.letter === spec.to)?.feature
  if (to === undefined) throw new Error(`The ${part} has no hole called ${spec.to}, and no side with that letter`)
  return { part, from: spec.from, to, times, gives }
}

function toRequirement(spec: PuzzleFile['must_hold'][number], parts: readonly Part[]): Requirement {
  if ('leaves_room' in spec) {
    const { between, less, from, to } = spec.leaves_room
    return { type: 'leaves-room', links: [toLink(between, parts, true), ...less.map((l) => toLink(l, parts, false))], from, to }
  }
  if ('keeps_gap' in spec) return { type: 'keeps-gap', ...spec.keeps_gap }
  if ('lines_up' in spec) return { type: 'lines-up', ...spec.lines_up }
  if ('aims_at' in spec) return { type: 'aims-at', part: spec.aims_at.part, feature: spec.aims_at.feature, distance: spec.aims_at.distance, limit: spec.aims_at.within }
  if ('closes_on' in spec) return { type: 'closes-on', ...spec.closes_on }
  if ('assembles' in spec) return { type: 'assembles', parts: spec.assembles }
  if ('bolts_through' in spec) return { type: 'bolts-through', ...spec.bolts_through }
  if ('screws_through' in spec) return { type: 'screws-through', parts: spec.screws_through }
  if ('lowers_over' in spec) return { type: 'lowers-over', ...spec.lowers_over }
  if ('seats_in' in spec) return { type: 'seats-in', ...spec.seats_in }
  if ('passes_through' in spec) return { type: 'passes-through', part: spec.passes_through.part, feature: spec.passes_through.feature, opening: spec.passes_through.opening }
  if ('max_clearance' in spec) return { type: 'max-clearance', ...spec.max_clearance }
  if ('max_offset' in spec) return { type: 'max-offset', ...spec.max_offset }
  if ('center_distance' in spec) return { type: 'center-distance', ...spec.center_distance }
  if ('min_wall' in spec) return { type: 'min-wall', ...spec.min_wall }
  if ('max_gap' in spec) return { type: 'max-gap', part: spec.max_gap.part, feature: spec.max_gap.feature, limit: spec.max_gap.limit }
  if ('max_variation' in spec) return { type: 'max-variation', ...spec.max_variation }
  if ('thickness_within' in spec) return { type: 'thickness-within', ...spec.thickness_within }
  if ('max_step' in spec) return { type: 'max-step', ...spec.max_step }
  return { type: 'max-fim', ...spec.max_fim }
}

type OneBatch = Extract<PuzzleFile['batch'], { seed: number }>
function toBatch(spec: OneBatch): BatchSpec {
  const { seed, count } = spec
  switch (spec.kind) {
    case 'cylinders':
      return { kind: spec.kind, seed, count, size: spec.size, locationSpread: spec.location_spread, tiltSpread: spec.tilt_spread,
        ...(spec.after && { after: { feature: spec.after.feature, size: spec.after.size, locationSpread: spec.after.location_spread, tiltSpread: spec.after.tilt_spread } }), ...(spec.beside && { beside: { feature: spec.beside.feature, size: spec.beside.size, locationSpread: spec.beside.location_spread } }), ...(spec.side && { side: spec.side }) }
    case 'pin':
      return { kind: spec.kind, seed, count, size: spec.size, bendSpread: spec.bend_spread, leanSpread: spec.lean_spread }
    case 'slab':
      return { kind: spec.kind, seed, count, size: spec.size, bendSpread: spec.bend_spread, tiltSpread: spec.tilt_spread }
    case 'edge':
      return { kind: spec.kind, seed, count, offsetMean: spec.offset_mean, offsetSpread: spec.offset_spread, waviness: spec.waviness }
    case 'turned':
      return { kind: spec.kind, seed, count, size: spec.size, eccentricSpread: spec.eccentric_spread, taperSpread: spec.taper_spread }
  }
}

const alike = (a: SizeLimits | undefined, b: SizeLimits) => a?.min === b.min && a.max === b.max

function withAnswer(part: Part, featureId: string, answer: Answer): Part {
  const { count, size } = answer
  // The thickness of a slab is also the height of its outside, so all three stay the same.
  const slab = size && part.features.find((f) => f.id === featureId && f.kind === 'slab')
  const thick = slab?.kind === 'slab' ? slab.size : undefined
  return {
    ...part,
    ...(size && thick && alike(part.thickness, thick) && { thickness: size }),
    features: part.features.map((f) => {
      if (f.id === featureId && f.kind === 'cylinders') return { ...f, ...(count !== undefined && { statedCount: count }), ...(size && { size }) }
      if (size && thick && f.id === featureId && f.kind === 'slab') return { ...f, size }
      return size && thick && f.kind === 'cylinders' && alike(f.height, thick) ? { ...f, height: size } : f
    }),
    controls: [...part.controls.filter((c) => c.target.feature !== featureId), ...toControls(answer, featureId)],
  }
}

const widest = (end: Turned = []) => Math.max(0, ...end.map(([, radius]) => radius))

type MachineSpec = NonNullable<PuzzleFile['machine']>
const half = ({ min, max }: SizeLimits) => (min + max) / 4

/** What the machine needs is said once, in `must_hold`, and its sheet gives the same numbers. */
function toMachine(spec: MachineSpec, parts: readonly Part[], needs: PuzzleFile['must_hold']): Machine {
  switch (spec.use) {
    case 'gear-pair': return toGears(spec, parts, needs)
    case 'excavator-bucket': {
      const play = needs.flatMap((r) => ('max_clearance' in r ? [r.max_clearance] : []))[0]
      const round = (id: string) => parts.flatMap((p) => p.features).find((f): f is CylinderPattern => f.id === id && f.kind === 'cylinders')
      const [pin, boss, flange, bore] = ['outside', 'boss', 'flange', 'bore'].map(round)
      if (!play || !pin?.height || !boss?.height || !flange?.height || !bore) throw new Error('An excavator bucket needs a round-rod in a boss-with-bore, and a max_clearance between them')
      const collar = 2 * half(flange.height)
      return bucketKit({ pin: { size: Math.round(2 * half(bore.size)), length: 2 * half(pin.height) }, bushing: { radius: half(boss.size), collar, length: 2 * half(boss.height) + collar }, play: play.limit })
    }
    case 'reactor': {
      const drop = needs.flatMap((r) => ('passes_through' in r ? [r.passes_through] : []))[0]
      const rod = parts.flatMap((p) => p.features).find((f): f is CylinderPattern => f.id === drop?.feature && f.kind === 'cylinders')
      if (typeof drop?.opening !== 'number' || !rod?.height) throw new Error('A reactor needs a round-rod that passes through a tube of one size')
      const ends = parts.flatMap(({ looks }) => (looks && 'ends' in looks ? [looks.ends.top, looks.ends.foot] : []))
      if (Math.max(...ends.map(widest)) > rod.size.max / 2) throw new Error('A control rod goes all the way into its tube, so its ends can\'t be wider than the rest of it')
      return reactorKit({ tube: drop.opening, length: 2 * half(rod.height) })
    }
    case 'disc-brake': {
      const thick = needs.flatMap((r) => ('thickness_within' in r ? [r.thickness_within] : []))[0]
      const even = needs.flatMap((r) => ('max_variation' in r ? [r.max_variation] : []))[0]
      const disc = parts.flatMap((p) => p.features).find((f): f is CylinderPattern => f.id === 'outside' && f.kind === 'cylinders')
      if (!thick || !even || !disc) throw new Error('A disc brake needs a round-spacer with max_variation and thickness_within')
      return discBrakeKit({ radius: half(disc.size), from: thick.from, to: thick.to, even: even.limit })
    }
    case 'piston-engine': {
      const sealed = needs.flatMap((r) => ('max_gap' in r ? [r.max_gap] : []))[0]
      const head = parts.find((p) => p.id === sealed?.part)
      const [w, h] = (['y', 'x'] as const).map((normal) => head?.features.flatMap((f) => (f.kind === 'plane' && f.normal === normal && f.length !== undefined ? [f.length] : []))[0])
      const openings = head ? openingsOf(head) : []
      const pockets = openings.filter((o) => o.from === 0 && openings.some((p) => p.from === o.to && p.at.join() === o.at.join()))
      if (!sealed || !head?.thickness || !w || !h || pockets.length !== 2) throw new Error('A piston engine needs a max_gap under a built part, with two pockets in its face and a hole for a plug above each of them')
      const high = 2 * half(head.thickness)
      // The part is drawn looking at its face, so it is the other way round once that face is down.
      const over = ({ at: [x, y], radius }: Opening) => ({ at: [x - w / 2, h / 2 - y] as Vec2, radius })
      return engineKit({
        size: [w, h], high, cylinders: pockets.map(over), bolts: openings.filter((o) => o.from === 0 && o.to === high).map(over), gap: sealed.limit,
        cut: cutAcross(head, h / 2).map(({ x, z }) => ({ u: [x[0] - w / 2, x[1] - w / 2], z })),
      })
    }
    case 'diesel-engine': {
      const thick = needs.flatMap((r) => ('min_wall' in r ? [r.min_wall] : []))[0]
      const part = parts.find((p) => p.id === thick?.part)
      const rail = part && railOf(part)
      if (!thick || !rail || thick.outer !== rail.outside.id || thick.feature !== rail.bore.id) throw new Error('A diesel engine needs min_wall between the bore and the outside of a pressure-rail')
      const { feet, outlets, long, outside, bore } = rail
      return dieselKit({ rail: { radius: half(outside.size), long, bore: 2 * half(bore.size), feet, outlets }, wall: thick.limit, pressure: spec.pressure })
    }
    case 'feed-pump': {
      const turns = needs.flatMap((r) => ('max_fim' in r ? [r.max_fim] : []))
      const [seal, drum] = (['any-one-section', 'whole-surface'] as const).map((over) => turns.find((t) => t.over === over))
      const part = parts.find((p) => p.id === seal?.part)
      const steps = (part && steppedOf(part)?.steps) ?? []
      if (!seal || !drum || steps.length !== 5 || steps[1]?.feature !== seal.feature || steps[3]?.feature !== drum.feature) throw new Error('A feed pump needs a stepped-shaft with a seat for a seal, a length for the impellers and a drum, and max_fim for one ring of the first and all of the last')
      return feedPumpKit({ shaft: steps, seal, drum })
    }
    case 'laser-printer': {
      const drum = needs.flatMap((r) => ('max_fim' in r ? [r.max_fim] : []))[0]
      const part = parts.find((p) => p.id === drum?.part)
      const steps = (part && steppedOf(part)?.steps) ?? []
      if (!drum || drum.over !== 'whole-surface' || steps.length !== 5 || steps[2]?.feature !== drum.feature) throw new Error('A laser printer needs a stepped-shaft with a drum between two flanges, and max_fim for all of the drum')
      return laserPrinterKit({ shaft: steps, drum, roller: spec.roller })
    }
    case 'reactor-vessel': {
      const [over, seat] = [needs.flatMap((r) => ('lowers_over' in r ? [r.lowers_over] : []))[0], needs.flatMap((r) => ('seats_in' in r ? [r.seats_in] : []))[0]]
      const [vessel, head] = (over?.parts ?? []).map((id) => parts.find((p) => p.id === id))
      const fit = over && vessel && head && vesselOf(vessel, head, over.studs)
      if (!fit || JSON.stringify(over) !== JSON.stringify(seat)) throw new Error('The vessel of a reactor needs lowers_over and seats_in for the same two round flanges, one with a bore and one with a lip, and the same studs')
      return reactorVesselKit(fit)
    }
    case 'cordless-drill': {
      const shut = needs.flatMap((r) => ('closes_on' in r ? [r.closes_on] : []))[0]
      const part = parts.find((p) => p.id === shut?.part)
      const body = part && halfOf(part)
      if (!shut || !body) throw new Error('A cordless drill needs closes_on for the groove in a molded-half')
      return { use: spec.use, motor: shut.size, play: shut.play, body }
    }
    case 'wing-in-air': {
      const steps = needs.flatMap((r) => ('max_step' in r ? [r.max_step] : []))
      const [front, rear] = [FRONT, REAR].map((id) => steps.find((s) => s.feature === id))
      const [panel, around] = [front?.part, front?.against].map((id) => { const part = parts.find((p) => p.id === id); return part && skinOf(part) })
      if (!front || !rear || panel?.kind !== 'panel' || around?.kind !== 'opening' || front.at !== 'start' || rear.at !== 'end') throw new Error('A wing in the air needs max_step at the start of the front and at the end of the rear of a wing-skin, against one with an opening')
      if (JSON.stringify(panel.shape) !== JSON.stringify(around.shape)) throw new Error('The panel and the opening it goes into have to be drawn to the same section')
      const limits = ({ proud, recessed }: typeof front) => ({ proud, recessed })
      const both = { front: limits(front), rear: limits(rear) }
      inAir(both)
      return { use: spec.use, shape: panel.shape, wide: panel.wide, opening: around, steps: both }
    }
    case 'elevator-shaft': {
      const aim = needs.flatMap((r) => ('aims_at' in r ? [r.aims_at] : []))[0]
      const mount = parts.find((p) => p.id === aim?.part)
      const bore = mount?.features.find((f): f is CylinderPattern => f.id === aim?.feature && f.kind === 'cylinders')
      const [center, layers] = [bore?.centers[0], mount && layersOf(mount)]
      if (!aim || !mount?.thickness || !bore || !center || !layers) throw new Error('An elevator shaft needs aims_at for a bore in a built part')
      if (aim.distance <= mount.thickness.max) throw new Error(`The mark has to be above the ${mount.id}, so its distance must be more than ${mount.thickness.max}`)
      const [x, y] = center
      return elevatorKit({
        outlines: layers.map((l) => outlineOf(l).map(([a, b]): Vec2 => [x - a, y - b])), high: 2 * half(mount.thickness), bore: bore.size.min, distance: aim.distance, within: aim.within,
        cut: cutAcross(mount, y).map(({ x: [a, b], z }) => ({ u: [x - b, x - a], z })),
      })
    }
    case 'battery-module': {
      const row = needs.flatMap((r) => ('leaves_room' in r ? [r.leaves_room] : []))[0]
      const [stands, fills] = [row?.less.flatMap((l) => ('across' in l ? [] : [l]))[0], row?.less.flatMap((l) => ('across' in l ? [l] : []))[0]]
      const [under, plate, cell] = [row?.between.part, stands?.part, fills?.part].map((id) => parts.find((p) => p.id === id))
      const hole = (part: Part | undefined, id: string | undefined) => part?.features.find((f): f is CylinderPattern => f.id === id && f.kind === 'cylinders')
      const [first, last, own] = [hole(under, row?.between.from), hole(under, row?.between.to), hole(plate, stands?.from)]
      const [body, outline, shape] = [under, plate, cell].map((p) => (p ? layersOf(p) ?? [] : [])) as [readonly Layer[], readonly Layer[], readonly Layer[]]
      if (!row || row.less.length !== 2 || stands?.times !== 2 || !fills || !under?.thickness || !plate?.thickness || !cell?.thickness || !first || !last || !own || !body[0] || !outline[0] || !shape[0]) throw new Error('A battery module needs leaves_room between two holes of a built base, less two built end plates and any number of built cells')
      const most = (layer: Layer, k: 0 | 1) => Math.max(...outlineOf(layer).map((p) => p[k]))
      const [[ax, ay] = [0, 0], [bx, by] = [0, 0], [x, y] = [0, 0]] = [first.centers[0], last.centers[0], own.centers[0]]
      const [deep, tall] = [most(shape[0], 0), most(shape[0], 1)]
      return moduleKit({
        base: { size: [most(body[0], 0), most(body[0], 1)], high: 2 * half(under.thickness), holes: Math.hypot(bx - ax, by - ay) },
        plate: { outline: outlineOf(outline[0]).map(([a, b]): Vec2 => [y - b, a - x]), high: 2 * half(plate.thickness), hole: 2 * half(own.size) },
        cell: { thick: 2 * half(cell.thickness), deep, high: tall, tip: Math.max(...shape.map((l) => most(l, 1))) }, count: fills.times, room: { from: row.from, to: row.to }, vary: spec.cells_vary,
      })
    }
    case 'turbocharger': {
      const around = needs.flatMap((r) => ('keeps_gap' in r ? [r.keeps_gap] : []))[0]
      const fit = around && turboOf({ type: 'keeps-gap', ...around }, (id) => parts.find((p) => p.id === id))
      if (!around || !fit) throw new Error('A turbocharger needs keeps_gap for a stepped-shaft with a bladed wheel at each end, that turns in one round-housing and runs in the next one, which has a scroll')
      const [own, held] = [[around.turns.feature, ...around.through.map((t) => t.to)], Object.keys(spec.holds)]
      if (own.length !== held.length || own.some((id) => !held.includes(id))) throw new Error(`A turbocharger has to say what the shops can hold on ${own.join(', ')}`)
      return turbochargerKit({ fit, holds: spec.holds })
    }
    case 'aileron': {
      const row = needs.flatMap((r) => ('lines_up' in r ? [r.lines_up] : []))[0]
      const bracket = parts.find((p) => p.id === row?.part)
      const bore = bracket?.features.find((f): f is CylinderPattern => f.id === row?.feature && f.kind === 'cylinders')
      const [base] = bracket ? layersOf(bracket) ?? [] : []
      const side = bracket?.features.find((f): f is PlanarFace => f.kind === 'plane' && f.normal === 'y')
      if (!row || !bracket?.thickness || !bore?.centers[0] || !base || side?.length === undefined) throw new Error('An aileron needs lines_up for a bore in a built part')
      const [[x, y], high] = [bore.centers[0], 2 * half(bracket.thickness)]
      // On the wing its sides are behind it, so it is seen the other way round.
      const across = ([a, b]: Vec2): Vec2 => [x - b, x - a]
      const through: Vec2 = [-row.pin / 2, row.pin / 2]
      return aileronKit({
        outline: outlineOf(base).map(([a, b]): Vec2 => [x - a, y - b]), ledge: y, spar: x, straight: side.flat ?? side.length, high, pin: row.pin,
        cut: cutAcross(bracket, y).flatMap(({ x: span, z }) => {
          const [a, b] = across(span)
          const left: Vec2[] = a < through[0] && b > through[1] ? [[a, through[0]], [through[1], b]] : [[a, b]]
          return left.map((u) => ({ u, z }))
        }),
      })
    }
  }
}

function toGears(spec: Extract<MachineSpec, { use: 'gear-pair' }>, parts: readonly Part[], needs: PuzzleFile['must_hold']): Machine {
  const need = needs.flatMap((r) => ('center_distance' in r ? [r.center_distance] : []))[0]
  const [from, to] = [need?.from, need?.to].map((id) => parts.find((p) => p.id === need?.part)?.features.find((f) => f.id === id && f.kind === 'cylinders'))
  if (!need || from?.kind !== 'cylinders' || to?.kind !== 'cylinders') throw new Error('A gear pair needs a center_distance between two bores')
  const [[ax = 0, ay = 0] = [], [bx = 0, by = 0] = []] = [from.centers[0], to.centers[0]]
  const distance = Number(Math.hypot(bx - ax, by - ay).toFixed(6))
  const teeth = (spec.module * (spec.teeth[0] + spec.teeth[1])) / 2
  if (Math.abs(distance - teeth) > 1e-6) throw new Error(`These gears run ${teeth} apart, but the bores are ${distance} apart`)
  return { ...spec, distance, limit: need.limit, bearing: { min: from.size.min, max: from.size.min }, bores: [need.from, need.to] }
}

/** One of the player's parts as it is before they start. */
function blankPart(parts: readonly Part[], player: Owned): Part {
  const blank = parts.find((p) => p.id === player.part)
  const lost = player.features.find((f) => !blank?.features.some((other) => other.id === f))
  if (!blank || lost !== undefined) throw new Error(`The player's feature "${player.part}/${lost ?? player.features[0]}" is not in the parts list`)
  return blank
}

/** A puzzle file with every answer in it by feature. */
type Whole = Pick<PuzzleFile, 'must_hold'> & Pick<Puzzle, 'player' | 'startsFrom' | 'reference' | 'expect'> & { part: string }

/** The player has to be able to change everything that is wrong, so the drawing can only hold what they could have put on it. */
function couldDraw(drawn: Drawn, player: Puzzle['player']): void {
  const answers = Object.values(drawn)
  const [frames, sizes] = [answers.flatMap(framesOf), answers.flatMap((a) => a.size ?? [])]
  const strange = frames.find(([name]) => !player.tools.includes(name))
  if (!frames.length && !sizes.length && answers.every((a) => a.count === undefined)) throw new Error('starts_from has nothing on it. Leave it out for a blank callout')
  if (strange) throw new Error(`starts_from has ${strange[0]} on it, which the player has no tool for`)
  if (sizes.length && !player.sets_size) throw new Error('starts_from has a size on it, which the player cannot set')
}

/** The same drawing for each feature in the same order, whatever is left out. */
const eachOf = (drawn: Drawn, says: (answer: Answer) => unknown): string => JSON.stringify(Object.entries(drawn).sort(([a], [b]) => (a < b ? -1 : 1)).map(([feature, answer]) => [feature, says(answer)]))

/** What a drawing says, however it was written down. */
const meant = (drawn: Drawn): string => eachOf(drawn, (answer) => [answer.count, answer.size, toControls(answer, '').map(({ characteristic, target, segments }) => [characteristic, target.attach, segments.map((s) => [s.value, s.diameter, s.modifier, s.unequal, s.projected, s.datums.map((d) => [d.letter, d.boundary])])]).sort()])

/** Three finished drawings leave nothing to draw, and no two of them may come to the same. */
function choices(quotes: readonly Quote[], { player, startsFrom, reference }: Whole): void {
  if (player.tools.length || player.sets_size || startsFrom) throw new Error('With quotes to choose from the player draws nothing, so there can be no tools, no size to set and no starts_from')
  const names = quotes.map((q) => q.from)
  const twice = names.find((name, i) => names.indexOf(name) !== i)
  if (twice) throw new Error(`Two of the quotes are from ${twice}`)
  const all = quotes.map((q) => meant(q.answer))
  if (new Set(all).size < all.length) throw new Error('Two of the quotes say the same')
  if (!all.includes(meant(reference))) throw new Error('One of the quotes has to be the reference')
}

/** Whether two drawings are the same but for the datums in their frames. */
const datumsAside = (drawn: Drawn): string => eachOf(drawn, (answer) => [answer.count, answer.size, framesOf(answer).map(([name, frame]) => [name, frame.value, frame.modifier, frame.unequal, frame.projected, frame.diameter, frame.attach])])

/** Where only the datums can be changed, whatever else the best drawing has must be on it from the start. */
function onlyDatums({ startsFrom: drawn, reference, expect }: Whole): void {
  if (!drawn) throw new Error('The player can only change the datums, so the puzzle needs a starts_from with everything else on it')
  if (datumsAside(drawn) !== datumsAside(reference)) throw new Error('The player can only change the datums, but starts_from and the reference differ in something else')
  const strange = expect.findIndex(({ answer }) => datumsAside(answer) !== datumsAside(reference))
  if (strange >= 0) throw new Error(`The player can only change the datums, so they can never draw number ${strange + 1} under expect`)
}

/** A pallet of rejects is there to be sorted: this drawing turned all of them down, and the best one gets back just those that work. */
function sortable(rejects: readonly number[], parts: readonly Part[], { must_hold, part, startsFrom, reference }: Whole): void {
  const need = must_hold.flatMap((r) => ('closes_on' in r ? [r.closes_on] : []))[0]
  const cradle = parts.find((p) => p.id === need?.part)?.features.find((f) => f.id === need?.feature && f.kind === 'cradle')
  if (!need || cradle?.kind !== 'cradle' || need.part !== part) throw new Error('Only halves that close around something can be on the reject pallet')
  const frames = [startsFrom, reference].map((drawn) => drawn?.[need.feature]?.['profile-of-a-surface'])
  const [passes, best] = frames.map((frame) => {
    const { outside, inside } = frame ? profileZone(frame) : { outside: 0, inside: 0 }
    return (d: number) => d <= outside + 1e-9 && d >= -inside - 1e-9
  }) as [(d: number) => boolean, (d: number) => boolean]
  if (!frames[0]) throw new Error('The rejects were turned down by a drawing, so the puzzle needs a starts_from with a profile on it')
  const kept = rejects.find(passes)
  if (kept !== undefined) throw new Error(`The half that is ${kept} off is on the reject pallet, but starts_from accepts it`)
  const wrong = rejects.find((d) => best(d) !== shellWorks({ radius: cradle.radius, holds: need.size, play: need.play }, [d], 1e-9))
  if (wrong !== undefined) throw new Error(`The half that is ${wrong} off ${best(wrong) ? 'does not work, but the reference accepts it' : 'works, but the reference turns it down'}`)
  if (rejects.every(best) || !rejects.some(best)) throw new Error('Some of the rejects have to be good, and some of them bad')
}

function listed([first, ...others]: readonly string[]): Features {
  if (first === undefined) throw new Error('The player needs a feature')
  return [first, ...others]
}

/** The parts that are the player's, with the features of each, in the order of the file. */
function ownedIn(own: readonly Own[]): Owned[] {
  const twice = own.find((o, i) => own.findIndex((other) => other.feature === o.feature) !== i)
  if (twice) throw new Error(`The player has ${twice.feature} twice`)
  return [...new Set(own.map((o) => o.part))].map((part) => ({ part, features: listed(own.filter((o) => o.part === part).map((o) => o.feature)) }))
}

/** A batch for each of the player's features. */
function toBatches(batch: PuzzleFile['batch'], features: Features): Problem['batch'] {
  const by = 'seed' in batch && typeof batch.seed === 'number' ? { [features[0]]: batch as OneBatch } : batch as Readonly<Record<string, OneBatch>>
  const strange = Object.keys(by).find((name) => !features.includes(name)) ?? features.find((f) => !by[f])
  if (strange !== undefined) throw new Error(`There has to be one batch for each of the player's features, which are ${features.join(' and ')}, but not for anything else: look at ${strange}`)
  return Object.fromEntries(Object.entries(by).map(([feature, spec]) => [feature, toBatch(spec)]))
}

/** Reads a puzzle file. Throws with a readable message if anything in it is missing or misspelled. */
export function loadPuzzle(text: string): Puzzle {
  const file = readFile(parse(text))
  const { id, title, teaches, brief, hints, must_hold, rejects } = file
  const own = Array.isArray(file.player) ? file.player : (typeof file.player.feature === 'string' ? [file.player.feature] : file.player.feature).map((feature): Own => ({ ...file.player as Own, feature }))
  const only = Array.isArray(file.player) ? undefined : file.player.only
  const [player, ...also] = ownedIn(own)
  if (!player) throw new Error('The player needs a feature')
  const { part } = player
  const features = featuresOf({ player, also })
  if (!file.quotes && own.some((o) => !o.tools.length && !o.sets_size)) throw new Error('The player needs a tool, the size limits to set, or quotes to choose from')
  const [tools, sets_size] = [[...new Set(own.flatMap((o) => o.tools))], own.some((o) => o.sets_size)]
  const drawn = (answer: Answer | Drawn) => drawnOn(features, answer)
  const parts = Object.entries(file.parts).map(([name, spec]) => buildPart(name, spec))
  const [blank, ...blanks] = [player, ...also].map((o) => blankPart(parts, o)) as [Part, ...Part[]]
  if (own.some((o) => o.sets_size && [blank, ...blanks].find((p) => p.id === o.part)?.features.some((f) => o.feature === f.id && f.kind !== 'cylinders' && f.kind !== 'slab'))) {
    throw new Error('The player can only set the size limits of something round, or a thickness')
  }
  const startsFrom = file.starts_from && drawn(file.starts_from)
  const quotes = file.quotes?.map((q) => ({ from: q.from, answer: drawn(q.answer) }))
  const whole: Whole = {
    must_hold, part, player: { tools, ...(sets_size && { sets_size }), only }, reference: drawn(file.reference), expect: file.expect.map((e) => ({ ...e, answer: drawn(e.answer) })),
    ...(startsFrom && { startsFrom }),
  }
  const nothing = features.length > 1 ? features.find((f) => !Object.keys(whole.reference[f] ?? {}).length) : undefined
  if (nothing !== undefined) throw new Error(`The reference has nothing on ${nothing}`)
  if (quotes) choices(quotes, whole)
  if (startsFrom) couldDraw(startsFrom, whole.player)
  if (only) onlyDatums(whole)
  if (rejects) sortable(rejects, parts, whole)
  const pin = Object.values(file.parts).flatMap((p) => (p.use === 'plate-with-pins' ? [p.pins.called] : []))[0]
  const other = parts.find((p) => p.id !== part)?.id.replaceAll('-', ' ')
  // Some parts meet nothing that has a drawing, so those go by what they work with.
  const against = must_hold.flatMap((r) => ('bolts_through' in r ? ['bolt'] : 'passes_through' in r ? r.passes_through.called ?? [] : 'max_gap' in r ? [r.max_gap.called] : 'max_variation' in r ? ['indicator'] : 'max_offset' in r ? ['axis'] : 'min_wall' in r ? ['wall'] : 'max_fim' in r ? [r.max_fim.over === 'whole-surface' ? 'blade' : 'seal'] : []))[0]
  const machine = file.machine && toMachine(file.machine, parts, must_hold)
  const mate = (machine && !isKit(machine) ? { 'gear-pair': 'gears', 'cordless-drill': 'motor', 'wing-in-air': undefined }[machine.use] : undefined) ?? pin ?? other ?? against ?? 'pin'
  const { reference, expect } = whole
  return {
    id, title, teaches, brief, hints, player: whole.player, own: own.map(({ part: on, feature, tools: with_, sets_size: size }) => ({ part: on, feature, tools: with_, sets_size: size })), reference, expect,
    names: { part: part.replaceAll('-', ' '), mate },
    ...(machine && { machine }),
    ...(startsFrom && { startsFrom }),
    ...(rejects && { rejects }),
    ...(quotes && { quotes }),
    problem: {
      parts,
      player,
      requirements: must_hold.map((need) => toRequirement(need, parts)),
      ...(file.in_order && { inOrder: true }),
      batch: toBatches(file.batch, features),
      reference: withAnswers(blank, player, reference),
      ...(also.length && { also: also.map((o, i) => ({ ...o, reference: withAnswers(blanks[i] as Part, o, reference) })) }),
      solvedAt: file.solved_at,
    },
  }
}

const withAnswers = (part: Part, { features }: Owned, drawn: Drawn): Part => Object.entries(drawn).filter(([feature]) => features.includes(feature)).reduce((so, [feature, answer]) => withAnswer(so, feature, answer), part)

/** Every part of the player's with an answer filled in: one for each of their features, or one by itself where they have only one. */
export function answerToParts({ problem }: Pick<Puzzle, 'problem'>, answer: Answer | Drawn): [Part, ...Part[]] {
  const { parts, player, also = [] } = problem
  const drawn = drawnOn(featuresOf(problem), answer)
  return [player, ...also].map((o) => withAnswers(blankPart(parts, o), o, drawn)) as [Part, ...Part[]]
}

/** The first of those, which in most puzzles is the only one. */
export const answerToPart = (puzzle: Pick<Puzzle, 'problem'>, answer: Answer | Drawn): Part => answerToParts(puzzle, answer)[0]

/** Every handbook page a puzzle needs: what it teaches, and the controls it offers. */
export const topicsOf = ({ teaches, player }: Pick<Puzzle, 'teaches' | 'player'>): string[] => [...new Set([...teaches, ...player.tools])]

/** Whether this version can draw a puzzle and act it out. */
export const canShow = ({ problem }: Puzzle): boolean => problem.requirements.every((r) => SHOWN[r.type])
const SHOWN: Readonly<Record<Requirement['type'], boolean>> = { assembles: true, 'bolts-through': true, 'screws-through': true, 'lowers-over': true, 'seats-in': true, 'passes-through': true, 'max-clearance': true, 'max-offset': true, 'min-wall': true, 'center-distance': true, 'lines-up': true, 'aims-at': true, 'closes-on': true, 'max-step': true, 'max-fim': true, 'max-gap': true, 'max-variation': true, 'thickness-within': true, 'leaves-room': true, 'keeps-gap': true }

/** Whether the size on the player's callout is a thickness and not a diameter. Without a name it is about the first of their features. */
export const ofThickness = ({ problem: { reference, player, also = [] } }: Pick<Puzzle, 'problem'>, feature: string = player.features[0]): boolean =>
  [{ ...player, reference }, ...also].some((o) => o.features.includes(feature) && o.reference.features.some((f) => f.id === feature && f.kind === 'slab'))
