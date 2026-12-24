import { useSyncExternalStore } from 'react'
import { Book } from './Book'
import { Broken, Guard } from './Guard'
import { Drafts, Home } from './Home'
import { PuzzleScreen } from './PuzzleScreen'
import { type Entry, entries } from './puzzles'
import { reportLink } from './report'
import { loadProgress } from './save'

const listen = (changed: () => void) => {
  addEventListener('hashchange', changed)
  return () => { removeEventListener('hashchange', changed) }
}

/** Addresses look like #/p08-dowel-cover or #/handbook/mmc, which work on any static host. */
export function App() {
  const id = useSyncExternalStore(listen, () => location.hash.replace(/^#\/?/, ''))
  const entry = entries.find((e) => e.puzzle.id === id && e.playable)
  return (
    <Guard key={id} instead={(message) => <Broken message={message} report={reportLink(entry, entry ? loadProgress(entry.puzzle.id).draft : {}, { broken: message })} />}>
      <Page id={id} entry={entry} />
    </Guard>
  )
}

function Page({ id, entry }: { id: string; entry: Entry | undefined }) {
  const [folder, page] = id.split('/')
  if (folder === 'handbook') {
    return (
      <div className="book-room">
        <Book id={page} onOpen={(to) => { location.hash = to ? `#/handbook/${to}` : '#/handbook' }} leave={<a href="#/">All puzzles</a>} />
      </div>
    )
  }
  if (id === 'drafts') return <Drafts />
  return entry ? <PuzzleScreen key={id} entry={entry} /> : <Home />
}
