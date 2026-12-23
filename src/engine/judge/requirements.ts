import { featureBounds } from '../bounds/bounds'
import { onlySegment, requireFeature } from '../model/lookup'
import type { CylinderPattern, FeatureState, Part, Requirement } from '../model/types'
import { profileZone } from '../bounds/profile'
import { EPSILON, passesGauge } from './conform'
import { searchStep, stepClosedForm, stepMargin, type WorstStep } from './edge'
import { runoutFrames } from './inspect'
import { fimClosedForm, indicatorMovement, searchFim, type WorstFim } from './turned'
import { closedFormMargin, type Pair, searchWorstPair, type WorstPair } from './worst'

export type WorstCase =
  | ({ type: 'assembles' } & WorstPair)
  | ({ type: 'max-step' } & WorstStep)
  | ({ type: 'max-fim' } & WorstFim)

/** What every kind of requirement must be able to answer. Add new kinds here. */
export type Check = {
  /** Worst margin over every legal part, from a formula. Negative means some legal part fails. */
  closedForm: () => number
  /** A legal part with that margin, found without using the formula. */
  search: () => WorstCase
  /** Does this one manufactured part work, whatever legal parts it meets? Used for the score. */
  works: (state: FeatureState) => boolean
}

export function prepareCheck(requirement: Requirement, parts: ReadonlyMap<string, Part>): Check {
  const part = (id: string): Part => {
    const found = parts.get(id)
    if (!found) throw new Error(`No part called "${id}"`)
    return found
  }
  const wrongState = (state: FeatureState): never => {
    throw new Error(`"${requirement.type}" cannot be checked on a ${state.kind} feature`)
  }

  switch (requirement.type) {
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
      const { feature: id } = requirement
      const stations = requireFeature(part(requirement.part), id, 'edge').stations.length
      const frame = onlySegment(part(requirement.part), id, 'profile-of-a-surface')
      const against = onlySegment(part(requirement.against), id, 'profile-of-a-surface')
      const zone = profileZone(against)
      return {
        closedForm: () => stepClosedForm(frame, against, requirement),
        search: () => ({ type: 'max-step', ...searchStep(frame, against, requirement, stations) }),
        works: (state) => state.kind === 'edge'
          ? [zone.outside, -zone.inside].every((edge) =>
              stepMargin(state.offsets, state.offsets.map(() => edge), requirement) >= -EPSILON)
          : wrongState(state),
      }
    }
    case 'max-fim': {
      const feature = requireFeature(part(requirement.part), requirement.feature, 'turned')
      const frames = runoutFrames(part(requirement.part), requirement.feature)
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

function pairFor(parts: Part[]): Pair {
  const sides = parts.map((part) => {
    const found = part.features.filter((f): f is CylinderPattern => f.kind === 'cylinders')
    if (found.length !== 1 || !found[0]) throw new Error(`Expected one cylinder pattern on ${part.id}`)
    return { feature: found[0], frame: onlySegment(part, found[0].id, 'position') }
  })
  const pin = sides.find((s) => s.feature.material === 'external')
  const hole = sides.find((s) => s.feature.material === 'internal')
  if (!pin || !hole) throw new Error('An assembly needs pins on one part and holes on the other')
  return { pin: pin.feature, pinFrame: pin.frame, hole: hole.feature, holeFrame: hole.frame }
}
