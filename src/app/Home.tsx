import { type ReactNode, useState } from 'react'
import { PlateDrawing } from '../drawing/PlateDrawing'
import { answerToPart } from '../puzzle/load'
import { entries, type Entry } from './puzzles'
import { loadProgress } from './save'

function useProgress({ puzzle, approved }: Entry) {
  const [{ solved, tries, draft }] = useState(() => loadProgress(puzzle.id))
  const state = solved ? 'Solved' : tries.length ? `${tries.length} ${tries.length === 1 ? 'try' : 'tries'} so far` : 'Not tried yet'
  return { draft, solved, words: `${state}${approved ? '' : ' · Draft, not yet reviewed'}` }
}

function Card({ entry }: { entry: Entry }) {
  const { puzzle } = entry
  const { draft, words } = useProgress(entry)
  return (
    <a className="puzzle-card" href={`#/${puzzle.id}`}>
      <PlateDrawing part={answerToPart(puzzle, draft)} width={420} height={330} />
      <span className="card-words">
        <b>{puzzle.title}</b>
        <span>{puzzle.brief}</span>
        <small>{words}</small>
      </span>
    </a>
  )
}

/** The way in while no puzzle has been approved. */
function FirstDraft({ entry }: { entry: Entry }) {
  const { solved, words } = useProgress(entry)
  return <a className="draft-link" href={`#/${entry.puzzle.id}`}><b>{solved ? 'The first puzzle' : 'Try the first puzzle'}</b><span>{entry.puzzle.title}. {words}</span></a>
}

function Shelf({ title, words, children }: { title: string; words: string; children: ReactNode }) {
  return (
    <div className="home">
      <header>
        <h1>{title}</h1>
        <p>{words}</p>
      </header>
      <main>{children}</main>
      <footer>
        <p>Based on ASME Y14.5-2018. This game is not certified, approved or endorsed by ASME.</p>
        <p><a href="https://github.com/jackhale98/virtual-condition">Source code and plan</a></p>
      </footer>
    </div>
  )
}

/** Only puzzles that a person has reviewed and approved. */
export function Home() {
  const ready = entries.filter((e) => e.approved && e.playable)
  const [first] = entries.filter((e) => !e.approved && e.playable)
  return (
    <Shelf title="Virtual Condition" words="You draw the tolerances. The shop makes the worst part your drawing allows, and you see whether it still works.">
      {ready.map((entry) => <Card key={entry.puzzle.id} entry={entry} />)}
      <div className="shelf-links">
        {!ready.length && first && <FirstDraft entry={first} />}
        <a className="book-link" href="#/handbook"><b>Handbook</b><span>Look up a symbol, or anything a puzzle uses.</span></a>
        {entries.some((e) => !e.approved) && <a className="draft-link" href="#/drafts"><b>Drafts and review packets</b><span>Puzzles waiting for an engineer to check them.</span></a>}
      </div>
    </Shelf>
  )
}

/** Puzzles still waiting for review, with what the reviewer needs. */
export function Drafts() {
  const drafts = entries.filter((e) => !e.approved)
  return (
    <Shelf title="Draft puzzles" words="These have not been reviewed yet, so something in them may be wrong. Each review packet shows the answer and how it was worked out.">
      {drafts.filter((e) => e.playable).map((entry) => (
        <div className="draft" key={entry.puzzle.id}>
          <Card entry={entry} />
          <a href={`review/${entry.puzzle.id}.html`}>Review packet, with the answer</a>
        </div>
      ))}
      <div className="waiting">
        <h2>Written, but not playable yet</h2>
        <ul>
          {drafts.filter((e) => !e.playable).map(({ puzzle }) => (
            <li key={puzzle.id}><b>{puzzle.title}</b><span>{puzzle.brief}</span><a href={`review/${puzzle.id}.html`}>Review packet, with the answer</a></li>
          ))}
        </ul>
        <p><a href="#/">All puzzles</a></p>
      </div>
    </Shelf>
  )
}
