import { useState } from 'react'
import { PlateDrawing } from '../drawing/PlateDrawing'
import { answerToPart } from '../puzzle/load'
import { comingCount, entries, type Entry } from './puzzles'
import { loadProgress } from './save'

function Card({ entry: { puzzle, approved } }: { entry: Entry }) {
  const [{ solved, tries, draft }] = useState(() => loadProgress(puzzle.id))
  const state = solved ? 'Solved' : tries.length ? `${tries.length} ${tries.length === 1 ? 'try' : 'tries'} so far` : 'Not tried yet'
  return (
    <a className="puzzle-card" href={`#/${puzzle.id}`}>
      <PlateDrawing part={answerToPart(puzzle, draft)} width={420} height={330} />
      <span className="card-words">
        <b>{puzzle.title}</b>
        <span>{puzzle.brief}</span>
        <small>{state}{approved ? '' : ' · Draft, not yet reviewed'}</small>
      </span>
    </a>
  )
}

export function Home() {
  return (
    <div className="home">
      <header>
        <h1>Virtual Condition</h1>
        <p>You draw the tolerances. The shop makes the worst part your drawing allows, and you see whether it still works.</p>
      </header>
      <main>
        {entries.map((entry) => <Card key={entry.puzzle.id} entry={entry} />)}
        <p className="coming">{comingCount} more puzzles are written and still need their scenes built.</p>
      </main>
      <footer>
        <p>Based on ASME Y14.5-2018. This game is not certified, approved or endorsed by ASME.</p>
        <p><a href="https://github.com/jackhale98/virtual-condition">Source code and plan</a></p>
      </footer>
    </div>
  )
}
