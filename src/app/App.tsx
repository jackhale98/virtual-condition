import { useLayoutEffect, useSyncExternalStore } from 'react'
import { Book } from './Book'
import { Broken, Guard } from './Guard'
import { Drafts, Home } from './Home'
import { PuzzleScreen } from './PuzzleScreen'
import { type Entry, entries } from './puzzles'
import { QuoteScreen } from './QuoteScreen'
import { reportLink } from './report'
import { loadProgress } from './save'

const idIn = (address: string) => address.replace(/^[^#]*#?\/?/, '')

/** How far down each page was when it was left. The browser would keep that height for whatever page comes next. */
const left = new Map<string, number>()
history.scrollRestoration = 'manual'

const listen = (changed: () => void) => {
  const turned = (e: HashChangeEvent) => {
    left.set(idIn(e.oldURL), scrollY)
    changed()
  }
  addEventListener('hashchange', turned)
  return () => { removeEventListener('hashchange', turned) }
}

/** Addresses look like #/p08-dowel-cover or #/handbook/mmc, which work on any static host. */
export function App() {
  const id = useSyncExternalStore(listen, () => idIn(location.hash))
  const entry = entries.find((e) => e.puzzle.id === id && e.playable)
  // A puzzle opens at its drawing, and a page of the handbook at its title. A list is as it was left.
  const list = !entry && !id.startsWith('handbook')
  useLayoutEffect(() => { scrollTo(0, list ? left.get(id) ?? 0 : 0) }, [id, list])
  return (
    <Guard key={id} instead={(message) => <Broken message={message} report={reportLink(entry, entry ? loadProgress(entry.puzzle).draft : {}, { broken: message })} />}>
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
  if (!entry) return <Home />
  const [first, ...others] = entry.puzzle.quotes ?? []
  return first ? <QuoteScreen key={id} entry={entry} quotes={[first, ...others]} /> : <PuzzleScreen key={id} entry={entry} />
}
