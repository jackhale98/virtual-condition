import { type ComponentProps, lazy, type ReactNode, Suspense, useState } from 'react'
import type { Verdict } from '../engine'
import type { Act, Desk } from './acts/types'
import { BookDialog, PageSymbol } from './Book'
import { Guard } from './Guard'
import type { Arrangement } from './hooks'
import type { Entry } from './puzzles'
import { ReleaseBar, ShopSlip } from './Release'
import type { Slip, useHandbook, useShow } from './screen-hooks'
import type { ShopNote } from './words'

/** The parts of the page that every puzzle screen has. */

const Bench = lazy(() => import('./Bench'))

type HeaderProps = {
  entry: Entry
  arrangement: Arrangement
  slip: Slip
  onSlip: (slip: Slip) => void
  handbook: ReturnType<typeof useHandbook>
  /** How often the player has tried, and the lines to list, which can hold more than their own tries. */
  tries: { count: number; lines: ReactNode }
  /** Buttons that come first in the row. */
  children?: ReactNode
}

export function PuzzleHeader({ entry: { puzzle }, arrangement, slip, onSlip, handbook, tries, children }: HeaderProps) {
  const [hintCount, setHintCount] = useState(1)
  const { pages, read, fresh } = handbook
  const { hints } = puzzle
  const turn = (to: Slip) => { onSlip(slip === to ? undefined : to) }
  const readPage = (id?: string) => { onSlip(undefined); handbook.open(id) }
  return (
    <header className="rail top">
      <h1>{puzzle.title}</h1>
      <p className="brief">{puzzle.brief}</p>
      <nav aria-label="Puzzle">
        {children}
        <button type="button" aria-expanded={slip === 'tries'} disabled={!tries.lines} onClick={() => { turn('tries') }}>Tries{tries.count ? ` (${tries.count})` : ''}</button>
        <button type="button" aria-expanded={slip === 'hint'} onClick={() => { turn('hint') }}>Hint</button>
        <button type="button" aria-expanded={slip === 'book'} onClick={() => { turn('book') }}>Handbook{fresh > 0 && <span className="fresh">{fresh}<span> new</span></span>}</button>
        <a href="#/">{arrangement === 'phone' ? 'Puzzles' : 'All puzzles'}</a>
      </nav>
      {slip === 'book' && (
        <div className="header-slip book-slip" role="region" aria-label="In this puzzle">
          <h2>{fresh ? 'New in this puzzle' : 'In this puzzle'}</h2>
          <ul>
            {pages.map(({ page }) => <li key={page.id}><button type="button" onClick={() => { readPage(page.id) }}><PageSymbol symbol={page.symbol} size={28} />{page.title}{!read.includes(page.id) && <small>new</small>}</button></li>)}
          </ul>
          <button type="button" className="paper-button" onClick={() => { readPage() }}>Whole handbook</button>
          <button type="button" className="paper-button plain" onClick={() => { onSlip(undefined) }}>Close</button>
        </div>
      )}
      {slip === 'hint' && (
        <div className="header-slip" role="region" aria-label="Hints">
          <ol>{hints.slice(0, hintCount).map((h) => <li key={h}>{h}</li>)}</ol>
          {hintCount < hints.length && <button type="button" className="paper-button" onClick={() => { setHintCount(hintCount + 1) }}>Another hint</button>}
        </div>
      )}
      {slip === 'tries' && <div className="header-slip" role="region" aria-label="Earlier tries"><ul className="tries">{tries.lines}</ul></div>}
    </header>
  )
}

export function HandbookDialog({ handbook: { book, open, close } }: { handbook: ReturnType<typeof useHandbook> }) {
  return book && <BookDialog id={book.id} onOpen={open} onClose={close} />
}

/** An earlier try, or whatever else can be put back on the paper. */
export function TryLine({ title, words, onRestore }: { title: string; words: string; onRestore: () => void }) {
  return (
    <li>
      <b>{title}</b>
      <span>{words}</span>
      <button type="button" className="paper-button" onClick={onRestore}>Put it back</button>
    </li>
  )
}

export type PhoneView = 'bench' | 'sheet'
/** On a phone the drawing and the bench take turns. */
export function PhoneSwitch({ view, onView }: { view: PhoneView; onView: (view: PhoneView) => void }) {
  return (
    <div className="switch" role="group" aria-label="View">
      <button type="button" aria-pressed={view === 'sheet'} onClick={() => { onView('sheet') }}>Drawing</button>
      <button type="button" aria-pressed={view === 'bench'} onClick={() => { onView('bench') }}>Bench</button>
    </div>
  )
}

export function BenchSide(props: ComponentProps<typeof Bench>) {
  return (
    <div className="bench-side">
      <Guard instead={() => <div className="bench"><p className="slip-note">The bench did not load. The drawing and the shop still work. <button type="button" className="paper-button" onClick={() => { location.reload() }}>Try again</button></p></div>}>
        <Suspense fallback={<div className="bench waiting" />}><Bench {...props} /></Suspense>
      </Guard>
    </div>
  )
}

/** The bar that plays the release, once there is one. */
export function Show({ act, show: { film, play, left } }: { act: Act; show: ReturnType<typeof useShow> }) {
  return film && <ReleaseBar words={act.step} timeline={film} time={play.time} playing={play.playing} left={left} onSeek={play.seek} onToggle={play.toggle} onStep={play.step} />
}

type ResultProps = { note: ShopNote; verdict: Verdict | undefined; left: number; report: string; children?: ReactNode }
/** What the shop wrote. The share accepted says nothing about a drawing that lets a bad part through, so it is left out then. */
export function Result({ note, verdict, left, report, children }: ResultProps) {
  const { score, outcome } = verdict ?? {}
  return (
    <ShopSlip note={note} left={left}
      small={score === undefined || outcome === 'jams' ? undefined : `Good parts accepted: ${Math.min(100, Math.round(score * 100))} of 100, from 2,000 random ones. How much they vary is our assumption, not factory data.`}>
      {children}
      <a className="slip-report" href={report} target="_blank" rel="noreferrer">Is this wrong? Tell us</a>
    </ShopSlip>
  )
}

/** The button that everything on the page leads to, and what there is to know about the picture and the puzzle. */
export function SendBox({ scale, approved, report, children }: { scale: Desk['scale']; approved: boolean; report: string; children: ReactNode }) {
  return (
    <div className="send">
      {children}
      <p>{scale}{approved ? '' : ' Draft puzzle, not yet reviewed.'}</p>
      <a className="report" href={report} target="_blank" rel="noreferrer" title="Opens a form on GitHub in a new tab, with your drawing filled in">Report a problem</a>
    </div>
  )
}
