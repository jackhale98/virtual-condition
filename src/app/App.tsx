import { useSyncExternalStore } from 'react'
import { Book } from './Book'
import { Drafts, Home } from './Home'
import { PuzzleScreen } from './PuzzleScreen'
import { entries } from './puzzles'

const listen = (changed: () => void) => {
  addEventListener('hashchange', changed)
  return () => { removeEventListener('hashchange', changed) }
}

/** Addresses look like #/p08-dowel-cover or #/handbook/mmc, which work on any static host. */
export function App() {
  const id = useSyncExternalStore(listen, () => location.hash.replace(/^#\/?/, ''))
  const [folder, page] = id.split('/')
  if (folder === 'handbook') {
    return (
      <div className="book-room">
        <Book id={page} onOpen={(to) => { location.hash = to ? `#/handbook/${to}` : '#/handbook' }} leave={<a href="#/">All puzzles</a>} />
      </div>
    )
  }
  if (id === 'drafts') return <Drafts />
  const entry = entries.find((e) => e.puzzle.id === id && e.playable)
  return entry ? <PuzzleScreen key={id} entry={entry} /> : <Home />
}
