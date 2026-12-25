import type { Puzzle } from '../../puzzle/load'
import { isBuilt } from '../../parts/built'
import { railOf } from '../../parts/rails'
import { steppedOf } from '../../parts/shafts'
import { skinOf } from '../../parts/skins'
import { aimAct } from './aim'
import { boreAct } from './bore'
import { builtAct } from './built'
import { edgeAct } from './edge'
import { holesAct } from './holes'
import { lowerAct } from './lower'
import { mountAct } from './mount'
import { plugAct } from './plug'
import { railAct } from './rail'
import { rotorAct } from './rotor'
import { rowAct } from './row'
import { screwsAct } from './screws'
import { shaftAct } from './shaft'
import { shellsAct } from './shells'
import { skinAct } from './skin'
import { slabAct } from './slab'
import { turboAct } from './turbo'
import type { Act } from './types'

/** The act for the kind of feature this puzzle is about. */
export function actFor(puzzle: Puzzle): Act {
  const { reference, player } = puzzle.problem
  const own = reference.features.find((f) => f.id === player.features[0])
  const kind = own?.kind
  if (puzzle.problem.requirements.some((r) => r.type === 'lines-up')) return mountAct(puzzle)
  if (puzzle.problem.requirements.some((r) => r.type === 'aims-at')) return aimAct(puzzle)
  if (puzzle.problem.requirements.some((r) => r.type === 'leaves-room')) return rowAct(puzzle)
  if (puzzle.problem.requirements.some((r) => r.type === 'seats-in')) return lowerAct(puzzle)
  if (puzzle.problem.requirements.some((r) => r.type === 'keeps-gap')) return turboAct(puzzle)
  if (railOf(reference)) return railAct(puzzle)
  if (steppedOf(reference)) return rotorAct(puzzle)
  if (skinOf(reference)) return skinAct(puzzle)
  if (isBuilt(reference) && kind === 'cylinders') return builtAct(puzzle)
  switch (kind) {
    // Screws go into tapped holes. One hole is measured from the rest of its part. A pattern only has to fit whatever goes through it.
    case 'cylinders': return own?.kind === 'cylinders' && own.thread ? screwsAct(puzzle) : own?.kind !== 'cylinders' || own.centers.length > 1 ? holesAct(puzzle) : own.material === 'external' ? plugAct(puzzle) : boreAct(puzzle)
    case 'edge': return edgeAct(puzzle)
    case 'cradle': return shellsAct(puzzle)
    case 'turned': return shaftAct(puzzle)
    case 'slab': return slabAct(puzzle)
    default: throw new Error(`This screen cannot show a feature of kind "${kind ?? 'none'}" yet`)
  }
}
