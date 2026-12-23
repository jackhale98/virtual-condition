import { useSyncExternalStore } from 'react'
import { Home } from './Home'
import { PuzzleScreen } from './PuzzleScreen'
import { entries } from './puzzles'

const listen = (changed: () => void) => {
  addEventListener('hashchange', changed)
  return () => { removeEventListener('hashchange', changed) }
}

/** Addresses look like #/p08-dowel-cover, which works on any static host. */
export function App() {
  const id = useSyncExternalStore(listen, () => location.hash.replace(/^#\/?/, ''))
  const entry = entries.find((e) => e.puzzle.id === id)
  return entry ? <PuzzleScreen key={id} entry={entry} /> : <Home />
}
