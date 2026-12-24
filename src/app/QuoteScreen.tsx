import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Part, Verdict } from '../engine'
import { formatMm } from '../drawing/format'
import { isKit } from '../parts/machines'
import { answerToPart, type Quote } from '../puzzle/load'
import { actFor } from './acts'
import type { Chosen } from './acts/types'
import { useArrangement, useCalm, useSize } from './hooks'
import type { Entry } from './puzzles'
import { type Claim, CLAIM_WORDS, complete, type Order, orderedFrom, orderNote, orderWords, stamp, stillThere } from './quotes'
import { reportLink } from './report'
import { Rule } from './Rule'
import { loadProgress, storeProgress, type Try } from './save'
import { DESK, type Shop, useHandbook, useJudge, useShow, useSlip } from './screen-hooks'
import { BenchSide, HandbookDialog, type PhoneView, PhoneSwitch, PuzzleHeader, Result, SendBox, Show, TryLine } from './screen-parts'
import { Sheet, type SheetName } from './Sheet'

const CLAIMS = Object.keys(CLAIM_WORDS) as Claim[]

/** A puzzle without anything to draw: the player looks through the drawings of a few shops, says what each of them does, and orders from one. */
export function QuoteScreen({ entry, quotes }: { entry: Entry; quotes: readonly [Quote, ...Quote[]] }) {
  const { puzzle, approved } = entry
  const { problem, names } = puzzle
  const { features } = problem.player
  const act = useMemo(() => actFor(puzzle), [puzzle])
  const arrangement = useArrangement()
  const calm = useCalm()

  // ---- the attempt ----
  const [saved] = useState(() => loadProgress(puzzle))
  const [order, setOrder] = useState<Order>(() => stillThere(saved.order, quotes))
  const [tries, setTries] = useState<readonly Try[]>(saved.tries)
  const [solved, setSolved] = useState(saved.solved)
  const [shop, setShop] = useState<Shop>(DESK)
  useEffect(() => { storeProgress(puzzle, { draft: saved.draft, tries: [...tries], solved, order }) }, [puzzle, saved.draft, tries, solved, order])

  // ---- the drawings ----
  const home = act.views[0]?.id ?? ''
  const [view, setView] = useState(home)
  const [from, setFrom] = useState(quotes[0].from)
  const [sheet, setSheet] = useState<SheetName>(`quote-${from}`)
  const [large, setLarge] = useState(false)
  const quote = quotes.find((q) => q.from === from) ?? quotes[0]
  const own = useMemo(() => answerToPart(puzzle, quote.answer), [puzzle, quote])
  const machine = useMemo(() => puzzle.machine && { name: isKit(puzzle.machine) ? puzzle.machine.name : names.mate, runs: puzzle.machine }, [puzzle, names])
  const mate = problem.parts.find((p) => p.id !== problem.player.part)
  const open = (name: SheetName) => {
    setSheet(name)
    const next = quotes.find((q) => name === `quote-${q.from}`)
    if (!next) return
    setFrom(next.from)
    // The quotes only differ in the player's own feature, so that is what comes back into sight.
    setView(home)
    setShop(DESK)
  }

  // ---- the handbook ----
  const handbook = useHandbook(puzzle)
  const [slip, setSlip] = useSlip(arrangement !== 'phone' && handbook.fresh === handbook.pages.length && !saved.tries.length && !saved.order ? 'book' : undefined)

  // ---- the part on the bench ----
  /** The locked frame last picked on the drawing, while the rules show what it allows. */
  const [looked, setLooked] = useState<string>()
  const [chosen, setChosen] = useState<Chosen>({})
  const paper = useRef<HTMLDivElement>(null)
  const paperSize = useSize(paper)
  const covered = arrangement === 'wide' ? paperSize.width + 24 : 0
  const small = arrangement !== 'wide' || (covered > 0 && covered < 500)
  const desk = useMemo(() => act.desk(own, view, chosen, small), [act, own, view, chosen, small])
  const [phoneView, setPhoneView] = useState<PhoneView>('sheet')
  const turnTo = (to: PhoneView) => {
    setPhoneView(to)
    document.querySelector('.switch')?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
  }
  /** Whatever is stamped, the proof is the part as it lies on the bench now. */
  const press = (claim: Claim) => {
    setView(home)
    setShop(DESK)
    const made = Object.fromEntries(act.desk(own, home, chosen, small).sliders.map((s) => [s.key, s.value]))
    setOrder(stamp(order, quote.from, claim === 'order' ? { claim } : { claim, made }))
  }
  const lookBack = (name: string) => {
    const made = order[name]?.made
    if (made) setChosen((old) => ({ ...old, ...made }))
    open(`quote-${name}`)
  }

  // ---- the shop ----
  const judge = useJudge(problem)
  const place = () => {
    const shopName = orderedFrom(order)
    const ordered = quotes.find((q) => q.from === shopName)
    if (!ordered) return
    const drawing = answerToPart(puzzle, ordered.answer)
    setSlip(undefined)
    setLarge(false)
    setFrom(ordered.from)
    setSheet(`quote-${ordered.from}`)
    setShop({ at: 'judging' })
    judge(drawing, (verdict) => {
      const { outcome, margin, score } = verdict
      const { solved: proven } = orderNote(puzzle, act, order, verdict)
      setShop({ at: 'back', drawing, verdict })
      const said = JSON.stringify(order)
      setTries((old) => [...old.filter((t) => JSON.stringify(t.order) !== said), { answer: ordered.answer, outcome, order, ...(outcome === 'solved' && { proven }), ...(margin !== undefined && { margin }), ...(score !== undefined && { score }) }].slice(-20))
      if (proven) setSolved(true)
      if (arrangement === 'phone') turnTo('bench')
    }, (message) => { setShop({ at: 'broken', message }) })
  }
  const noteOf = useCallback(({ verdict }: { drawing: Part; verdict: Verdict }) => orderNote(puzzle, act, order, verdict).note, [puzzle, act, order])
  const show = useShow(act, shop, desk, calm, noteOf)
  const { result, film, note } = show
  const right = result && orderNote(puzzle, act, order, result.verdict).solved
  const report = useMemo(() => reportLink(entry, quote.answer, { verdict: result?.verdict, broken: shop.at === 'broken' ? shop.message : undefined, order: orderWords(puzzle, act, order) }), [entry, quote, result, shop, puzzle, act, order])

  // ---- parts of the page ----
  const advice = view === home ? `Slide a ${names.part} into shape, then stamp what it shows.` : `This is the same in all three quotes. Press ${act.views[0]?.label ?? ''} for what differs.`
  const help = <p className="help" aria-live="polite">{film ? '' : advice}</p>
  const stamps = (
    <div className="stamps" role="group" aria-label={`Your stamp on the quote from ${quote.from}`}>
      {CLAIMS.map((claim) => <button key={claim} type="button" className={`stamp ${claim}`} aria-pressed={order[quote.from]?.claim === claim} onClick={() => { press(claim) }}>{CLAIM_WORDS[claim]}</button>)}
    </div>
  )
  const form = (
    <ul className="order-form" aria-label="Your order">
      {quotes.map(({ from: name }) => {
        const given = order[name]
        return (
          <li key={name}>
            <button type="button" aria-current={sheet === `quote-${name}` ? 'true' : undefined} onClick={() => { lookBack(name) }}>
              <b>{name}</b>
              {given ? <span className={`said ${given.claim}`}>{CLAIM_WORDS[given.claim]}{given.made && act.proves && <small>{act.proves.made(given.made).words}</small>}</span> : <span className="said none">No stamp yet</span>}
            </button>
          </li>
        )
      })}
    </ul>
  )
  const panel = <div className="panel">{arrangement !== 'wide' && help}{stamps}{arrangement !== 'wide' && form}</div>

  const rules = (
    <div className="rules">
      {arrangement === 'wide' && form}
      <div className="made" style={{ '--count': desk.sliders.length } as CSSProperties} role="group" aria-label={`The example ${names.part}, as made`}>
        <div className="made-views">
          {act.views.map(({ id, label }) => <button key={id} type="button" aria-pressed={view === id} onClick={() => { setView(id); setShop(DESK) }}>{label}</button>)}
        </div>
        {desk.sliders.map(({ key, readout, ...slider }) => (
          <Rule key={key} kind="part" {...slider} readout={<span className="reading" aria-hidden="true">{readout}</span>}
            onChange={(value) => { setChosen((old) => ({ ...old, [key]: value })); setShop(DESK) }} />
        ))}
      </div>
    </div>
  )
  const ready = complete(order, quotes)
  const sendButton = right ? <a className="brass" href="#/">All puzzles</a>
    : result ? <button type="button" className="brass" onClick={() => { setShop(DESK); if (arrangement === 'phone') turnTo('sheet') }}>Change the order</button>
    : <button type="button" className="brass" disabled={!ready || shop.at === 'judging'} onClick={place}>{shop.at === 'judging' ? 'Making it…' : 'Place the order'}</button>
  const shopSlip = note && <Result note={note} verdict={result?.verdict} left={covered + (small ? 12 : 24)} report={report} />

  return (
    <div className={`puzzle quotes ${arrangement}${arrangement === 'phone' ? ` show-${phoneView}` : ''}${large ? ' large' : ''}`}>
      <PuzzleHeader entry={entry} arrangement={arrangement} slip={slip} onSlip={setSlip} handbook={handbook} tries={{ count: tries.length, lines: tries.length > 0 && [...tries].reverse().map((t, i) => (
        <TryLine key={i} title={cameOf(t)} words={orderWords(puzzle, act, stillThere(t.order, quotes))} onRestore={() => { setOrder(stillThere(t.order, quotes)); setShop(DESK); setSlip(undefined) }} />
      )) }} />
      {arrangement === 'phone' && <PhoneSwitch view={phoneView} onView={setPhoneView} />}
      <main className={`table${film ? ' playing' : ''}`}>
        <BenchSide scene={show.scene} part={names.part} notes={show.notes} readings={Object.fromEntries(desk.sliders.map(({ key, readout }) => [key, readout]))} covered={covered} small={small} calm={calm}>
          {!film && arrangement !== 'phone' && shopSlip}
        </BenchSide>
        <div className="paper" ref={paper}>
          <Sheet own={own} quotes={quotes.map((q) => q.from)} mate={mate} machine={machine} features={features} sheet={sheet} onSheet={open} large={large && (arrangement === 'phone' ? 'scrolls' : 'fits')} onLarge={setLarge}
            placing={false} selected={view === home ? undefined : looked} sizable={false} framed rings={[]} onAttach={undefined} help={arrangement === 'wide' && help}
            onLook={(id) => {
              const control = own.controls.find((c) => c.id === id)
              const mine = control !== undefined && features.includes(control.target.feature)
              const to = control && !mine ? act.viewOf(control.characteristic, true, control.target.feature) : home
              setLarge(false)
              setView(looked === id && view !== home ? home : to)
              setLooked(mine ? undefined : id)
              if (!film) setShop(DESK)
              if (arrangement === 'phone') turnTo('bench')
            }}>
            {arrangement !== 'phone' && panel}
          </Sheet>
          {film && !large && arrangement !== 'phone' && shopSlip}
        </div>
      </main>
      <HandbookDialog handbook={handbook} />
      <footer className="rail bottom">
        {arrangement === 'phone' && <>{shopSlip}{!film && panel}</>}
        {film ? <Show act={act} show={show} /> : rules}
        <SendBox scale={(film ?? desk).scale} approved={approved} report={report}>
          {sendButton}
          {!result && <p>{ready ? 'All three quotes are stamped.' : 'Stamp all three quotes first.'}</p>}
        </SendBox>
      </footer>
    </div>
  )
}

/** What came of an earlier order. */
function cameOf({ outcome, margin = 0, score = 0, proven }: Try): string {
  if (outcome === 'solved') return proven ? 'Solved' : 'Right shop, wrong reason'
  return outcome === 'jams' ? `Failed by ${formatMm(-margin)}` : `Works, ${Math.round(score * 100)} of 100 accepted`
}
