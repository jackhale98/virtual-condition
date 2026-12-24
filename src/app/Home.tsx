import { type ReactNode, useState } from 'react'
import { PartDrawing } from '../drawing/PartDrawing'
import { answerToPart } from '../puzzle/load'
import { Words } from './Book'
import { Guard } from './Guard'
import { pages } from './handbook'
import { byHand, useCopy } from './offline'
import { entries, type Entry } from './puzzles'
import { ideaLink, PROJECT } from './report'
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
      <Guard instead={() => null}><PartDrawing part={answerToPart(puzzle, draft)} width={420} height={330} /></Guard>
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

/** A way to put the game on this device, where the browser has one. */
function Install() {
  const { install } = useCopy()
  const words = 'It gets its own icon and works without a connection.'
  if (install) return <button type="button" className="install-link" onClick={install}><b>Install the game</b><span>{words}</span></button>
  return byHand() ? <p className="install-link"><b>Put it on your home screen</b><span>Tap Share, then Add to Home Screen. {words}</span></p> : null
}

/** Only here, and never on a puzzle, so that nothing changes while someone is working. */
function Update() {
  const { update } = useCopy()
  return update ? <button type="button" className="install-link" onClick={update}><b>A new version is ready</b><span>Load it now. Your drawings and results are kept.</span></button> : null
}

function Shelf({ title, words, mark, children }: { title: string; words: string; mark?: boolean; children: ReactNode }) {
  const { saved } = useCopy()
  return (
    <div className="home">
      <header>
        <h1>{mark && <img src="./icons/logo.svg" alt="" width="72" height="72" />}{title}</h1>
        <p>{words}</p>
      </header>
      <main>
        <Update />
        {children}
      </main>
      <footer>
        <p>Based on ASME Y14.5-2018. This game is not certified, approved or endorsed by ASME.</p>
        {saved && <p>Saved on this device. It also works without a connection.</p>}
        <p><a href={PROJECT}>Source code and plan</a></p>
      </footer>
    </div>
  )
}

/** Only puzzles that a person has reviewed and approved. */
export function Home() {
  const ready = entries.filter((e) => e.approved && e.playable)
  const [first] = entries.filter((e) => !e.approved && e.playable)
  return (
    <Shelf mark title="Virtual Condition" words="You draw the tolerances. The shop makes the worst part your drawing allows, and you see whether it still works.">
      {ready.map((entry) => <Card key={entry.puzzle.id} entry={entry} />)}
      <div className="shelf-links">
        {!ready.length && first && <FirstDraft entry={first} />}
        <a className="book-link" href="#/handbook"><b>Handbook</b><span>Look up a symbol, or anything a puzzle uses.</span></a>
        <Install />
        {[...entries, ...pages].some((e) => !e.approved) && <a className="draft-link" href="#/drafts"><b>Drafts and review packets</b><span>What is waiting for an engineer to check it.</span></a>}
        <a className="idea-link" href={ideaLink} target="_blank" rel="noreferrer"><b>Suggest a puzzle</b><span>Know a part that is easy to get wrong? Tell us on GitHub.</span></a>
      </div>
    </Shelf>
  )
}

/** Everything still waiting for review, with what the reviewer needs. Handbook pages have one packet together. */
export function Drafts() {
  const drafts = entries.filter((e) => !e.approved)
  const unplayable = drafts.filter((e) => !e.playable)
  const toRead = pages.filter((p) => !p.approved)
  return (
    <Shelf title="Drafts" words="These have not been reviewed yet, so something in them may be wrong. Each review packet shows the answer and how it was worked out.">
      {drafts.filter((e) => e.playable).map((entry) => (
        <div className="draft" key={entry.puzzle.id}>
          <Card entry={entry} />
          <a href={`review/${entry.puzzle.id}.html`}>Review packet, with the answer</a>
        </div>
      ))}
      <div className="waiting">
        {toRead.length > 0 && <>
          <h2>Handbook pages</h2>
          <ul>{toRead.map(({ page }) => <li key={page.id}><b>{page.title}</b><span><Words>{page.short}</Words></span><a href={`review/handbook.html#${page.id}`}>Review this page</a></li>)}</ul>
        </>}
        {unplayable.length > 0 && <>
          <h2>Puzzles written, but not playable yet</h2>
          <ul>{unplayable.map(({ puzzle }) => <li key={puzzle.id}><b>{puzzle.title}</b><span>{puzzle.brief}</span><a href={`review/${puzzle.id}.html`}>Review packet, with the answer</a></li>)}</ul>
        </>}
        <p><a href="#/">All puzzles</a></p>
      </div>
    </Shelf>
  )
}
