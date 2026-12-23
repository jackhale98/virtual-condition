import { parse } from 'yaml'
import type { Part } from '../engine'
import { plateWithHolesAt } from '../parts/plates'
import { toControls } from '../puzzle/load'
import { page, type Page } from './schema'

/** Reads a handbook page. Throws with a readable message if anything in it is missing or misspelled. */
export const loadPage = (text: string): Page => page.parse(parse(text))

/** The plate on the page, with its callout as written unless something in it is changed. */
export function examplePlate({ example }: Page, change: { count?: number; modifier?: 'M' | 'L' | undefined } = {}): Part {
  const { position, ...rest } = example.callout
  const modifier = 'modifier' in change ? change.modifier : position?.modifier
  const callout = { ...rest, ...(position && { position: { ...position, modifier } }) }
  return plateWithHolesAt({
    id: 'plate', at: example.holes.at, edge: example.plate, size: example.holes.size,
    statedCount: change.count ?? example.callout.count ?? 1, controls: toControls(callout, 'holes'),
  })
}
