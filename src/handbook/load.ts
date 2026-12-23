import { parse } from 'yaml'
import type { Part } from '../engine'
import { loosePin } from '../parts/pins'
import { plateWithCurvedEdge, plateWithHolesAt } from '../parts/plates'
import { toControls } from '../puzzle/load'
import { type EdgeExample, type HolesExample, page, type Page } from './schema'

/** Reads a handbook page. Throws with a readable message if anything in it is missing or misspelled. */
export const loadPage = (text: string): Page => page.parse(parse(text))

/** The plate with holes on a page, with its callout as written unless something in it is changed. */
export function holesPlate(example: HolesExample, change: { count?: number; modifier?: 'M' | 'L' | undefined } = {}): Part {
  const { position, ...rest } = example.callout
  const modifier = 'modifier' in change ? change.modifier : position?.modifier
  const callout = { ...rest, ...(position && { position: { ...position, modifier } }) }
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

/** The part on a page, exactly as written, and the feature on it that the page is about. */
export const exampleOn = ({ example }: Page): { part: Part; feature: string } =>
  'pin' in example ? { part: loosePin(example.pin.size), feature: 'pin' }
    : 'edge' in example ? { part: edgePlate(example), feature: 'edge' }
    : { part: holesPlate(example), feature: 'holes' }
