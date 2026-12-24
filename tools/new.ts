import bolts from './templates/bolts.yaml?raw'
import bore from './templates/bore.yaml?raw'
import cover from './templates/cover.yaml?raw'
import edge from './templates/edge.yaml?raw'
import pin from './templates/pin.yaml?raw'
import plates from './templates/plates.yaml?raw'
import rod from './templates/rod.yaml?raw'
import screws from './templates/screws.yaml?raw'
import shaft from './templates/shaft.yaml?raw'
import spacer from './templates/spacer.yaml?raw'
import upright from './templates/upright.yaml?raw'
import wall from './templates/wall.yaml?raw'

const templates = { plates, bolts, bore, wall, edge, shaft, pin, rod, upright, cover, spacer, screws }
export type Kind = keyof typeof templates
export const TEMPLATES = Object.keys(templates) as Kind[]

/** A new puzzle that already works, with its words left to write and its numbers there to change. */
export function newPuzzle({ id, title, kind, taken = [] }: { id: string; title: string; kind: Kind; taken?: readonly string[] }): { puzzle: string; review: string } {
  if (!/^p\d{2}-[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new Error('Name a puzzle with p, two digits and a few words, such as p17-loose-bracket.')
  const same = taken.find((other) => other.slice(0, 3) === id.slice(0, 3))
  if (same) throw new Error(`That number is taken by ${same}.`)
  return {
    puzzle: templates[kind].replace('NEW_ID', id).replace('NEW_TITLE', JSON.stringify(title)),
    review: '# Only the project owner changes the status to approved.\nstatus: draft\n',
  }
}
