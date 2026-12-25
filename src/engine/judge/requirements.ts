import { featureBounds, lmcSize, zoneDiameter } from '../bounds/bounds'
import { onlySegment, requireFeature } from '../model/lookup'
import { measuredFrom } from '../model/measured'
import { axesOf, type Reseated, sidesOf } from '../model/sides'
import type { CylinderPattern, FeatureState, Part, Requirement, Studs } from '../model/types'
import { profileZone } from '../bounds/profile'
import { EPSILON, passesGauge } from './conform'
import { gapClosedForm, gapWorks, readAround, searchGap, type WorstGap } from './around'
import { type Aimed, aimClosedForm, missOf, searchAim, type WorstAim } from './aim'
import { type MadeParts, partIn, readChain, roomClosedForm, roomWorks, searchRoom, type WorstRoom } from './chain'
import { searchStep, stepClosedForm, stepMargin, type WorstStep } from './edge'
import { boltGauge, boltsClosedForm, type BoltedPair, searchBolts, type WorstBolts } from './bolts'
import { apart, distanceClosedForm, type Gears, searchDistance, type WorstDistance } from './distance'
import { offsetClosedForm, searchOffset, searchWall, wallAround, wallClosedForm, type WorstOffset, type WorstWall } from './bore'
import { axisControls, turnedFrames, slabFrames, threadDepth } from './inspect'
import { entryClosedForm, roomNeeded, searchEntry, type WorstEntry } from './round'
import { rowClosedForm, searchRow, type WorstRow } from './row'
import { clearanceClosedForm, searchClearance, type WorstPlay } from './play'
import { fimClosedForm, indicatorMovement, searchFim, type WorstFim } from './turned'
import { searchShells, type Shells, shellsClosedForm, shellWorks, type WorstShells } from './shells'
import { type Lowered, loweringClosedForm, lowersOver, searchLowering, type WorstLowering } from './lowering'
import { searchScrews, screwsClosedForm, screwsPass, type Screwed, type WorstScrews } from './screws'
import { measured, searchSlab, searchThickness, slabClosedForm, type SlabWhat, thicknessClosedForm, thicknessWorks, type WorstSlab, type WorstThickness } from './slab'
import { closedFormMargin, type Pair, searchWorstPair, type WorstPair } from './worst'

export type WorstCase =
  | ({ type: 'assembles' } & WorstPair)
  | ({ type: 'bolts-through' } & WorstBolts)
  | ({ type: 'screws-through' } & WorstScrews)
  | ({ type: 'lowers-over' | 'seats-in' } & WorstLowering)
  | ({ type: 'passes-through' } & WorstEntry)
  | ({ type: 'max-clearance' } & WorstPlay)
  | ({ type: 'max-offset' } & WorstOffset)
  | ({ type: 'center-distance' } & WorstDistance)
  | ({ type: 'lines-up' } & WorstRow)
  | ({ type: 'aims-at' } & WorstAim)
  | ({ type: 'closes-on' } & WorstShells)
  | ({ type: 'min-wall' } & WorstWall)
  | ({ type: 'max-step' } & WorstStep)
  | ({ type: 'max-fim' } & WorstFim)
  | ({ type: 'max-gap' | 'max-variation' } & WorstSlab)
  | ({ type: 'thickness-within' } & WorstThickness)
  | ({ type: 'leaves-room' } & WorstRoom)
  | ({ type: 'keeps-gap' } & WorstGap)

/** What every kind of requirement must be able to answer. Add new kinds here. */
export type Check = {
  /** Worst margin over every legal part, from a formula. Negative means some legal part fails. */
  closedForm: () => number
  /** A legal part with that margin, found without using the formula. */
  search: () => WorstCase
  /** Does this one manufactured part work, whatever legal parts it meets? Used for the score. */
  works: (state: FeatureState) => boolean
  /** The same for what several of the player's parts do together. No one of them then works or fails by itself. */
  together?: (made: MadeParts) => boolean
}

/** What matters about two parts that come together over studs. With `seated`, the lip of the second goes into the bore of the first as well. */
export function lowering(base: Part, over: Part, { size, stands }: Studs, seated: boolean): Lowered {
  const pattern = (part: Part) => {
    const found = part.features.find((f): f is CylinderPattern => f.kind === 'cylinders' && f.centers.length > 1)
    if (!found) throw new Error(`${part.id} has no circle of holes`)
    return found
  }
  const [threads, hole] = [pattern(base), pattern(over)]
  if (!threads.thread || !over.thickness) throw new Error('Studs need tapped holes to stand in, and a part of known thickness to come down over them')
  if (stands.min <= over.thickness.max) throw new Error(`The studs only stand ${stands.min} out, and the ${over.id} is up to ${over.thickness.max} thick, so there is no room for a nut`)
  const frame = onlySegment(base, threads.id, 'position')
  const lowered: Lowered = { threads, frame, depth: threadDepth(base, threads.id), stud: size, stands: stands.max, hole, holeFrame: onlySegment(over, hole.id, 'position'), through: over.thickness.max }
  if (!seated) return lowered

  // What centers each of them is datum B, square to the face. The smallest bore and the largest lip leave the least room.
  const [bore, lip] = [base, over].map((p) => requireFeature(p, p.datumFeatures.find((d) => d.letter === p.seating[1])?.feature ?? '', 'cylinders')) as [CylinderPattern, CylinderPattern]
  if (bore.material !== 'internal' || lip.material !== 'external' || !lip.height) throw new Error(`The ${over.id} needs a lip that goes into a bore in the ${base.id}`)
  const play = featureBounds(bore, onlySegment(base, bore.id, 'perpendicularity')).inner.diameter - featureBounds(lip, onlySegment(over, lip.id, 'perpendicularity')).outer.diameter
  const from = measuredFrom(base, threads.id, frame)
  const datum = from?.by === undefined ? undefined : requireFeature(base, from.by, 'cylinders')
  const [x, y] = from?.clock ?? [1, 0]
  return { ...lowered, lip: { high: lip.height.max, play, shift: datum ? zoneDiameter(datum, onlySegment(base, datum.id, 'position'), lmcSize(datum)) : 0, toward: [x / Math.hypot(x, y), y / Math.hypot(x, y)] } }
}

export function prepareCheck(requirement: Requirement, parts: ReadonlyMap<string, Part>): Check {
  const part = partIn(parts)
  const wrongState = (state: FeatureState): never => {
    throw new Error(`"${requirement.type}" cannot be checked on a ${state.kind} feature`)
  }

  const bore = (partId: string, feature: string) => ({ feature: requireFeature(part(partId), feature, 'cylinders'), frames: axisControls(part(partId), feature) })

  switch (requirement.type) {
    case 'bolts-through': {
      const [first, second] = requirement.parts.map((id) => {
        const feature = patternOn(part(id))
        return { feature, frame: onlySegment(part(id), feature.id, 'position') }
      }) as [BoltedPair['first'], BoltedPair['second']]
      const pair = { first, second, bolt: requirement.bolt }
      const gauge = boltGauge(second, requirement.bolt)
      return {
        closedForm: () => boltsClosedForm(pair),
        search: () => ({ type: 'bolts-through', ...searchBolts(pair) }),
        works: (state) => state.kind === 'cylinders'
          ? state.cylinders.every((c) => c.size >= requirement.bolt - EPSILON) && passesGauge(first.feature.centers, state.cylinders, gauge)
          : wrongState(state),
      }
    }
    case 'screws-through': {
      const [base, cover] = requirement.parts.map(part) as [Part, Part]
      const [threads, hole] = [patternOn(base, 'internal'), patternOn(cover, 'internal')]
      if (!threads.thread || !cover.thickness) throw new Error('Screws need tapped holes to stand in, and a part of known thickness to go through')
      const pair: Screwed = {
        threads, frame: onlySegment(base, threads.id, 'position'), depth: threadDepth(base, threads.id),
        hole, holeFrame: onlySegment(cover, hole.id, 'position'), through: cover.thickness.max,
      }
      return {
        closedForm: () => screwsClosedForm(pair),
        search: () => ({ type: 'screws-through', ...searchScrews(pair) }),
        works: (state) => (state.kind === 'cylinders' ? screwsPass(pair, state.cylinders) : wrongState(state)),
      }
    }
    case 'lowers-over':
    case 'seats-in': {
      const pair = lowering(part(requirement.parts[0]), part(requirement.parts[1]), requirement.studs, requirement.type === 'seats-in')
      return {
        closedForm: () => loweringClosedForm(pair),
        search: () => ({ type: requirement.type, ...searchLowering(pair) }),
        works: (state) => (state.kind === 'cylinders' ? lowersOver(pair, state.cylinders) : wrongState(state)),
      }
    }
    case 'passes-through': {
      const own = part(requirement.part)
      const [first] = own.seating
      const seat = own.features.find((f) => f.id === own.datumFeatures.find((d) => d.letter === first)?.feature)
      const entering = { ...bore(requirement.part, requirement.feature), square: seat?.kind === 'plane' }
      // By Rule #1 the smallest hole is a perfect one, so a part's own hole counts at its smallest size.
      const opening = typeof requirement.opening === 'number' ? requirement.opening : patternOn(part(requirement.opening), 'internal').size.min
      return {
        closedForm: () => entryClosedForm(entering, opening),
        search: () => ({ type: 'passes-through', ...searchEntry(entering, opening) }),
        works: (state) => state.kind === 'cylinders'
          ? state.cylinders.every((c) => roomNeeded(c, entering.square) <= opening + EPSILON)
          : wrongState(state),
      }
    }
    case 'max-clearance': {
      const { limit } = requirement
      const [a, b] = requirement.parts.map(part) as [Part, Part]
      const from = (p: Part, material: CylinderPattern['material']) => p.features.some((f) => f.kind === 'cylinders' && f.material === material)
      const [pins, holes] = from(a, 'internal') ? [b, a] : [a, b]
      const [pin, hole] = [patternOn(pins, 'external'), patternOn(holes, 'internal')]
      return {
        closedForm: () => clearanceClosedForm({ pin, hole }, limit),
        search: () => ({ type: 'max-clearance', ...searchClearance({ pin, hole }, limit) }),
        works: (state) => state.kind === 'cylinders' ? state.cylinders.every((c) => c.size - pin.size.min <= limit + EPSILON) : wrongState(state),
      }
    }
    case 'max-offset': {
      const { limit } = requirement
      // The hole matters where the part is used, so an order other than the one it seats in counts against it.
      const reseated = reseatedBy(part(requirement.part), requirement.feature)
      const located = { ...bore(requirement.part, requirement.feature), ...(reseated && { reseated }) }
      return {
        closedForm: () => offsetClosedForm(located, limit),
        search: () => ({ type: 'max-offset', ...searchOffset(located, limit) }),
        works: (state) => state.kind === 'cylinders'
          ? state.cylinders.every(({ ends }) => ends.every(([x, y]) => Math.hypot(x, y) <= limit + EPSILON))
          : wrongState(state),
      }
    }
    case 'center-distance': {
      const { limit, from, to, part: id } = requirement
      const measured = measuredFrom(part(id), to, onlySegment(part(id), to, 'position'))
      if (!measured) throw new Error(`${id} cannot be measured this way yet`)
      const pair: Gears = { from: bore(id, from), to: bore(id, to), measured: measured.how }
      const [a, b] = [pair.from.feature.centers[0], pair.to.feature.centers[0]]
      if (!a || !b || (measured.by !== undefined && measured.by !== from)) throw new Error(`"${to}" is not measured from "${from}"`)
      const basic = Math.hypot(b[0] - a[0], b[1] - a[1])
      return {
        closedForm: () => distanceClosedForm(pair, limit),
        search: () => ({ type: 'center-distance', ...searchDistance(pair, limit) }),
        works: (state) => {
          const [first, second] = [state.kind === 'cylinders' ? state.others?.[from] : undefined, state.kind === 'cylinders' ? state.cylinders[0] : undefined]
          return first && second ? apart(a, b, first, second).every((d) => Math.abs(d - basic) <= limit + EPSILON) : wrongState(state)
        },
      }
    }
    case 'lines-up': {
      const { part: id, feature, pin } = requirement
      const located = bore(id, feature)
      if (located.frames.length !== 1) throw new Error(`Only a position frame on "${feature}" can be judged for a row of parts`)
      const row = { bore: located, seat: mountedBy(part(id), feature), pin }
      return {
        closedForm: () => rowClosedForm(row),
        search: () => ({ type: 'lines-up', ...searchRow(row) }),
        // It has to leave the pin its room where that belongs, because the next part may be off the other way.
        works: (state) => state.kind === 'cylinders'
          ? state.cylinders.every(({ size, ends }) => ends.every((end) => size / 2 - Math.hypot(...end) >= pin / 2 - EPSILON))
          : wrongState(state),
      }
    }
    case 'aims-at': {
      const { part: id, feature, distance, limit } = requirement
      const { thickness: depth } = part(id)
      if (!depth) throw new Error(`Nothing says how long "${feature}" is`)
      const aimed: Aimed = { ...bore(id, feature), depth, distance }
      return {
        closedForm: () => aimClosedForm(aimed, limit),
        search: () => ({ type: 'aims-at', ...searchAim(aimed, limit) }),
        // Nobody simulated how long the bore is, so it counts as the shortest, which leans the most.
        works: (state) => state.kind === 'cylinders'
          ? state.cylinders.every((c) => Math.hypot(...missOf(c, depth.min, distance)) <= limit + EPSILON)
          : wrongState(state),
      }
    }
    case 'closes-on': {
      const { part: id, feature, size: holds, play } = requirement
      const { radius, stations } = requireFeature(part(id), feature, 'cradle')
      const shells: Shells = { radius, stations, frame: onlySegment(part(id), feature, 'profile-of-a-surface'), holds, play }
      return {
        closedForm: () => shellsClosedForm(shells),
        search: () => ({ type: 'closes-on', ...searchShells(shells) }),
        works: (state) => (state.kind === 'edge' ? shellWorks(shells, state.offsets, EPSILON) : wrongState(state)),
      }
    }
    case 'min-wall': {
      const { limit } = requirement
      const outer = requireFeature(part(requirement.part), requirement.outer, 'cylinders')
      const located = { ...bore(requirement.part, requirement.feature), outer }
      return {
        closedForm: () => wallClosedForm(located, limit),
        search: () => ({ type: 'min-wall', ...searchWall(located, limit) }),
        works: (state) => state.kind === 'cylinders'
          ? state.cylinders.every((c) => wallAround(outer.size.min, c) >= limit - EPSILON)
          : wrongState(state),
      }
    }
    case 'assembles': {
      const pair = pairFor(requirement.parts.map(part))
      const gauge = featureBounds(pair.pin, pair.pinFrame).outer.diameter
      return {
        closedForm: () => closedFormMargin(pair),
        search: () => ({ type: 'assembles', ...searchWorstPair(pair) }),
        works: (state) =>
          state.kind === 'cylinders' ? passesGauge(pair.hole.centers, state.cylinders, gauge) : wrongState(state),
      }
    }
    case 'max-step': {
      const { feature: id, at, proud, recessed } = requirement
      const stations = requireFeature(part(requirement.part), id, 'edge').stations.length
      const frame = onlySegment(part(requirement.part), id, 'profile-of-a-surface')
      const against = onlySegment(part(requirement.against), id, 'profile-of-a-surface')
      const zone = profileZone(against)
      return {
        closedForm: () => stepClosedForm(frame, against, requirement),
        search: () => ({ type: 'max-step', ...searchStep(frame, against, { proud, recessed }, stations, at) }),
        works: (state) => state.kind === 'edge'
          ? [zone.outside, -zone.inside].every((edge) =>
              stepMargin(state.offsets, state.offsets.map(() => edge), requirement, at) >= -EPSILON)
          : wrongState(state),
      }
    }
    case 'max-gap':
    case 'max-variation': {
      const { type, limit } = requirement
      const slab = requireFeature(part(requirement.part), requirement.feature, 'slab')
      const frames = slabFrames(part(requirement.part), requirement.feature)
      const what: SlabWhat = type === 'max-gap' ? 'gap' : 'variation'
      return {
        closedForm: () => slabClosedForm(slab, frames, what, limit),
        search: () => ({ type, ...searchSlab(slab, frames, what, limit) }),
        works: (state) => (state.kind === 'slab' ? measured(what, state) <= limit + EPSILON : wrongState(state)),
      }
    }
    case 'thickness-within': {
      const slab = requireFeature(part(requirement.part), requirement.feature, 'slab')
      const frames = slabFrames(part(requirement.part), requirement.feature)
      const between = { from: requirement.from, to: requirement.to }
      return {
        closedForm: () => thicknessClosedForm(slab, between),
        search: () => ({ type: 'thickness-within', ...searchThickness(slab, frames, between) }),
        works: (state) => (state.kind === 'slab' ? thicknessWorks(state, between) : wrongState(state)),
      }
    }
    case 'leaves-room': {
      const chain = readChain(requirement.links, part, requirement)
      return {
        closedForm: () => roomClosedForm(chain),
        search: () => ({ type: 'leaves-room', ...searchRoom(chain) }),
        works: () => { throw new Error('One part by itself leaves no room. It takes all of the row') },
        together: roomWorks(chain),
      }
    }
    case 'keeps-gap': {
      const around = readAround(requirement, part)
      return {
        closedForm: () => gapClosedForm(around),
        search: () => ({ type: 'keeps-gap', ...searchGap(around) }),
        works: () => { throw new Error('One part by itself has no gap around it. It takes all of them') },
        together: gapWorks(around),
      }
    }
    case 'max-fim': {
      const feature = requireFeature(part(requirement.part), requirement.feature, 'turned')
      const frames = turnedFrames(part(requirement.part), requirement.feature)
      return {
        closedForm: () => fimClosedForm(feature, frames, requirement),
        search: () => ({ type: 'max-fim', ...searchFim(feature, frames, requirement) }),
        works: (state) => state.kind === 'turned'
          ? indicatorMovement(state.sections, requirement.over) <= requirement.limit + EPSILON
          : wrongState(state),
      }
    }
  }
}

/** How a hole is measured, on a part that seats on its face, a long side and an end. A face that its frame leaves out only stops what no longer matters, so it comes last. */
function mountedBy(part: Part, featureId: string): Reseated {
  const letters = onlySegment(part, featureId, 'position').datums.map((d) => d.letter)
  const [sides, named, seated, center] = [sidesOf(part), axesOf(part, letters), axesOf(part, part.seating), requireFeature(part, featureId, 'cylinders').centers[0]]
  if (!sides || !named || !seated || !center) throw new Error(`${part.id} cannot be measured from ${letters.join('|')} yet`)
  return { sides, order: [...named, ...seated.filter((axis) => !named.includes(axis))], center }
}

/** The same, but nothing when that is the order it seats in. */
function reseatedBy(part: Part, featureId: string): Reseated | undefined {
  const letters = onlySegment(part, featureId, 'position').datums.map((d) => d.letter)
  return letters.join() === part.seating.slice(0, letters.length).join() ? undefined : mountedBy(part, featureId)
}

function patternOn(part: Part, material?: CylinderPattern['material']): CylinderPattern {
  const found = part.features.filter((f): f is CylinderPattern => f.kind === 'cylinders' && (material === undefined || f.material === material))
  if (found.length !== 1 || !found[0]) throw new Error(`Expected one cylinder pattern on ${part.id}`)
  return found[0]
}

function pinAndHole(sides: readonly CylinderPattern[]): { pin: CylinderPattern; hole: CylinderPattern } {
  const [pin, hole] = [sides.find((s) => s.material === 'external'), sides.find((s) => s.material === 'internal')]
  if (!pin || !hole) throw new Error('An assembly needs pins on one part and holes on the other')
  return { pin, hole }
}

function pairFor(parts: Part[]): Pair {
  const { pin, hole } = pinAndHole(parts.map((p) => patternOn(p)))
  const frameOf = (feature: CylinderPattern) => onlySegment(parts.find((p) => p.features.includes(feature)) as Part, feature.id, 'position')
  return { pin, pinFrame: frameOf(pin), hole, holeFrame: frameOf(hole) }
}
