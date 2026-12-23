import type { Puzzle } from '../../puzzle/load'
import { edgeAct } from './edge'
import { holesAct } from './holes'
import { shaftAct } from './shaft'
import type { Act } from './types'

/** The act for the kind of feature this puzzle is about. */
export function actFor(puzzle: Puzzle): Act {
  const { reference, player } = puzzle.problem
  const kind = reference.features.find((f) => f.id === player.feature)?.kind
  switch (kind) {
    case 'cylinders': return holesAct(puzzle)
    case 'edge': return edgeAct(puzzle)
    case 'turned': return shaftAct(puzzle)
    default: throw new Error(`This screen cannot show a feature of kind "${kind ?? 'none'}" yet`)
  }
}
