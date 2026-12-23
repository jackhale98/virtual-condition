import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { controlsOn, firstSegment, type Part, patternHold, releaseSteps, requireFeature, sectionLine, type Vec2, type Verdict, zoneDiameter } from '../engine'
import { frameWords } from '../drawing/cells'
import { formatMm } from '../drawing/format'
import type { AttachPoint } from '../drawing/PlateDrawing'
import { SymbolIcon } from '../drawing/symbols'
import { answerToPart } from '../puzzle/load'
import type { Answer } from '../puzzle/schema'
import { bodyLimits, leanRoom } from '../stage/example'
import { chooseFactor, exaggerate } from '../stage/exaggerate'
import { makeTimeline } from '../stage/timeline'
import { type Change, change, type FrameName, same, start } from './attempt'
import type { Scene } from './Bench'
import { CountEntry, MmEntry } from './Entry'
import { FrameEditor, nameOf } from './FrameEditor'
import { useArrangement, useCalm, useSize } from './hooks'
import { bodyFactor, type Made } from './live'
import { BookDialog, PageSymbol } from './Book'
import { pageFor, RULE_PAGES } from './handbook'
import type { Entry } from './puzzles'
import { ReleaseBar, ShopSlip, usePlayer } from './Release'
import { Rule } from './Rule'
import { drawingMax } from './rule-scale'
import { loadProgress, loadRead, storeProgress, type Try } from './save'
import { Sheet, type SheetName } from './Sheet'
import { openShop } from './shop'
import { boundsNotes, type ShopNote, verdictNote, type View } from './words'

const Bench = lazy(() => import('./Bench'))

type Shop =
  | { at: 'desk' }
  | { at: 'judging' }
  | { at: 'back'; drawing: Part; verdict: Verdict }
  | { at: 'broken'; message: string }

const DESK: Shop = { at: 'desk' }
const VIEWS: readonly [View, string][] = [['place', 'Place'], ['lean', 'Lean'], ['body', 'Face, edge']]

export function PuzzleScreen({ entry }: { entry: Entry }) {
  const { puzzle, approved } = entry
  const { problem, player, hints, names } = puzzle
  const feature = problem.player.feature
  const arrangement = useArrangement()
  const calm = useCalm()

  // ---- the attempt ----
  const [saved] = useState(() => loadProgress(puzzle.id))
  const [history, dispatch] = useReducer(change, saved.draft, start)
  const [tries, setTries] = useState<readonly Try[]>(saved.tries)
  const [solved, setSolved] = useState(saved.solved)
  const [shop, setShop] = useState<Shop>(DESK)
  const [picked, setPicked] = useState<FrameName>()
  const [placing, setPlacing] = useState<{ frame?: FrameName; attach?: AttachPoint }>({})
  const [sheet, setSheet] = useState<SheetName>('own')
  /** The locked frame last picked on the drawing, while the rules show what it allows. */
  const [looked, setLooked] = useState<string>()
  // ---- the handbook ----
  const inPuzzle = useMemo(() => [...new Set([...puzzle.teaches, ...player.tools])].flatMap((id) => pageFor(id) ?? []), [puzzle, player])
  const [read, setRead] = useState(loadRead)
  const fresh = inPuzzle.filter(({ page }) => !read.includes(page.id)).length
  /** The page the book is open at, or its list of pages when there is no `id`. */
  const [book, setBook] = useState<{ id?: string | undefined }>()
  const firstVisit = arrangement !== 'phone' && fresh === inPuzzle.length && !saved.tries.length && !Object.keys(saved.draft).length
  const [slip, setSlip] = useState<'hint' | 'tries' | 'book' | undefined>(firstVisit ? 'book' : undefined)
  // The list of pages opens by itself, so it also puts itself away once the player starts on something else.
  useEffect(() => {
    if (slip !== 'book') return
    const away = (e: Event) => { if (e.target instanceof Element && !e.target.closest('.rail.top')) setSlip(undefined) }
    document.addEventListener('pointerdown', away)
    document.addEventListener('focusin', away)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('focusin', away)
    }
  }, [slip])
  const readPage = (id?: string) => { setSlip(undefined); setBook({ id }) }
  const [hintCount, setHintCount] = useState(1)
  const [phoneView, setPhoneView] = useState<'bench' | 'sheet'>('sheet')
  const answer = history.present
  const own = useMemo(() => answerToPart(puzzle, answer), [puzzle, answer])
  const mate = problem.parts.find((p) => p.id !== problem.player.part)
  if (!mate) throw new Error('This screen needs a part to fit')

  useEffect(() => { storeProgress(puzzle.id, { draft: answer, tries: [...tries], solved }) }, [puzzle.id, answer, tries, solved])

  const send = useCallback((action: Change) => {
    dispatch(action)
    setShop(DESK)
  }, [])

  const tools = player.tools as readonly FrameName[]
  const placed = tools.filter((t) => answer[t])
  const current = picked && answer[picked] ? picked : placed[0]
  const frame = current && answer[current]

  const place = (frameName: FrameName, attach: AttachPoint) => {
    send({ type: 'place', frame: frameName, attach })
    setPicked(frameName)
    setPlacing({})
  }
  const pickTool = (name: FrameName) => {
    setSheet('own')
    if (arrangement === 'phone') setPhoneView('sheet')
    if (placing.attach) place(name, placing.attach)
    else if (answer[name] && name !== current) {
      setPicked(name)
      setPlacing({})
    } else setPlacing(placing.frame === name ? {} : { frame: name })
  }
  const attach = (to: AttachPoint) => {
    if (placing.frame) place(placing.frame, to)
    else setPlacing(placing.attach === to ? {} : { attach: to })
  }

  /** On a phone the two views take turns, and the one that matters scrolls into sight. */
  const turnTo = (view: 'bench' | 'sheet') => {
    setPhoneView(view)
    document.querySelector('.switch')?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
  }

  // ---- the live view ----
  const pattern = requireFeature(own, feature, 'cylinders')
  const outline = useMemo(() => {
    const edge = problem.reference.features.find((f) => f.kind === 'edge')
    return (edge?.stations ?? []) as readonly Vec2[]
  }, [problem])
  const centers = requireFeature(problem.reference, feature, 'cylinders').centers
  const [size, setSize] = useState((pattern.size.min + pattern.size.max) / 2)
  const hold = patternHold(own, feature)
  const [view, setView] = useState<View>('place')
  // An upright hole is the plain case, but where nothing stops a hole leaning, it starts by leaning.
  const [asMade, setAsMade] = useState<Omit<Made, 'size' | 'lean'> & { lean?: number }>({ reach: 1, face: 1, outline: 0 })
  const made: Made = useMemo(() => ({ size, lean: hold.square === 'round' ? 0 : 1, ...asMade }), [size, hold.square, asMade])
  const limits = bodyLimits(own)
  const position = controlsOn(own, feature).find((c) => c.characteristic === 'position' && c.target.attach === 'size')
  const segment = position && firstSegment(position)
  const zone = segment && hold.located !== 'no' ? zoneDiameter(pattern, segment, size) : undefined
  const reference = requireFeature(mate, mate.features.find((f) => f.kind === 'cylinders')?.id ?? '', 'cylinders').size.max
  const widest = segment ? Math.max(segment.value, 0.6) + pattern.size.max - pattern.size.min : 0.8
  const factor = chooseFactor({ reference, size: pattern.size, zone: widest, room: 20 })
  const show = useMemo(() => exaggerate(factor, reference), [factor, reference])

  // ---- the shop ----
  const worker = useRef<ReturnType<typeof openShop>>(undefined)
  useEffect(() => {
    const opened = openShop(problem)
    worker.current = opened
    return () => { opened.close() }
  }, [problem])
  const release = () => {
    setPlacing({})
    setSlip(undefined)
    setShop({ at: 'judging' })
    worker.current?.judge(own).then((verdict) => {
      const { outcome, margin, score } = verdict
      setShop({ at: 'back', drawing: own, verdict })
      setTries((old) => [...old.filter((t) => !same(t.answer, answer)), { answer, outcome, ...(margin !== undefined && { margin }), ...(score !== undefined && { score }) }].slice(-20))
      if (outcome === 'solved') setSolved(true)
      if (outcome === 'sent-back') setSheet('own')
      if (arrangement === 'phone') turnTo(outcome === 'sent-back' ? 'sheet' : 'bench')
    }, (error: unknown) => { setShop({ at: 'broken', message: error instanceof Error ? error.message : String(error) }) })
  }

  const result = shop.at === 'back' ? shop : undefined
  const film = useMemo(() => {
    if (!result) return undefined
    const { drawing, verdict } = result
    const steps = releaseSteps(drawing, feature, verdict)
    if (!steps.length || verdict.worst?.type !== 'assembles') return undefined
    const section = sectionLine(centers, verdict.worst.contacts)
    return { timeline: makeTimeline({ steps, worst: verdict.worst, centers, factor, reference }), section, focus: verdict.worst.contacts[0]?.index ?? 0 }
  }, [result, feature, centers, factor, reference])
  const play = usePlayer(film?.timeline, calm)
  const pose = film?.timeline.poseAt(play.time)

  const note: ShopNote | undefined = useMemo(() => {
    if (shop.at === 'broken') return { title: 'The game made a mistake', tone: 'fair', lines: ['This is our fault, not yours. Your drawing is safe.', shop.message] }
    return result && verdictNote(result.verdict, result.drawing, feature, names)
  }, [shop, result, feature, names])
  // The note waits until the picture has shown what it says.
  const telling = film?.timeline.stops.find((s) => (result?.verdict.outcome === 'wasteful' ? s.step.kind === 'section' : s.step.kind === 'clash' || s.step.kind === 'assemble'))
  const [told, setTold] = useState<Shop>()
  const reached = !film || (telling !== undefined && play.time >= telling.at - 0.6)
  useEffect(() => { if (reached) setTold(shop) }, [reached, shop])
  const noteShown = note && (reached || told === shop)

  const step = film?.timeline.stops.find((s) => play.time <= s.at + 1e-6) ?? film?.timeline.stops.at(-1)
  const scene: Scene = film
    ? { kind: 'release', timeline: film.timeline, section: film.section, focus: film.focus, time: play.time, playing: play.playing, scrapping: step?.step.kind === 'scrap' }
    : { kind: 'live', part: own, made, view }

  const rings = useMemo(() => {
    if (result?.verdict.outcome !== 'sent-back') return []
    const frames = result.verdict.rules.flatMap((hit) => hit.control ?? [])
    const callout = !frames.length || result.verdict.rules.some((hit) => hit.rule === 'count-matches')
    return [...new Set([...frames, ...(callout ? ['callout'] : [])])]
  }, [result])

  const notes = useMemo(() => (shop.at === 'desk' || shop.at === 'judging' ? boundsNotes(own, feature, size, view) : []), [shop.at, own, feature, size, view])

  // ---- keys ----
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlacing({})
        setSlip(undefined)
      }
      if (!(e.ctrlKey || e.metaKey) || (e.target instanceof HTMLInputElement && e.target.type === 'text')) return
      if (e.key.toLowerCase() === 'z') send({ type: e.shiftKey ? 'redo' : 'undo' })
      else if (e.key.toLowerCase() === 'y') send({ type: 'redo' })
      else return
      e.preventDefault()
    }
    addEventListener('keydown', keys)
    return () => { removeEventListener('keydown', keys) }
  }, [send])

  // ---- parts of the page ----
  const paper = useRef<HTMLDivElement>(null)
  const paperSize = useSize(paper)
  const covered = arrangement === 'wide' ? paperSize.width + 24 : 0
  const small = arrangement !== 'wide' || covered > 0 && covered < 500

  const advice = placing.frame ? 'Now pick where it goes: the size, or the surface of a hole.'
    : placing.attach ? `Now pick a control for the ${placing.attach === 'size' ? 'size' : 'surface'}.`
    : !placed.length ? 'Pick a control below, then where it goes.'
    : 'Change any box in the frame, then send it.'

  const sendButton = result && result.verdict.outcome !== 'sent-back'
    ? result.verdict.outcome === 'solved'
      ? <a className="brass" href="#/">All puzzles</a>
      : <button type="button" className="brass" onClick={() => { setShop(DESK); if (arrangement === 'phone') turnTo('sheet') }}>Fix the drawing</button>
    : <button type="button" className="brass" disabled={shop.at === 'judging'} onClick={release}>{shop.at === 'judging' ? 'Making it…' : 'Send to the shop'}</button>

  const help = <p className="help" aria-live="polite">{film ? '' : advice}</p>
  const editor = (
    <div className="panel">
      {arrangement !== 'wide' && help}
      <div className="tools" role="group" aria-label="Controls">
        {tools.map((name) => (
          <button key={name} type="button" className="tool" aria-pressed={placing.frame === name || (!placing.frame && !placing.attach && current === name)} data-placed={Boolean(answer[name])} onClick={() => { pickTool(name) }}>
            <SymbolIcon of={name} />{nameOf(name)}
          </button>
        ))}
        {current && <button type="button" className="tool plain" onClick={() => { send({ type: 'remove', frame: current }) }}>Remove</button>}
      </div>
      <div className="editor-row">
        <button type="button" className="count-label" aria-label="What is a count?" onClick={() => { readPage('pattern-count') }}>Count</button>
        <CountEntry className="count" label="How many holes this callout covers, such as 4X" value={answer.count} onChange={(value) => { send({ type: 'count', value }) }} />
        {current && frame
          ? <FrameEditor name={current} frame={frame} letters={[...own.datumFeatures.map((d) => d.letter), 'C']} send={send} onRead={readPage} />
          : <span className="frame-empty">No frame yet</span>}
      </div>
    </div>
  )

  const vary = (change: Partial<typeof asMade>) => {
    setAsMade((old) => ({ ...old, ...change }))
    setShop(DESK)
  }
  const leanMost = hold.square === 'round' ? leanRoom(own, feature, pattern, hold, made) : undefined
  const out = made.outline * (made.outline > 0 ? limits.outside : limits.inside)
  const outlineWords = Math.abs(out) < 5e-3 ? 'as drawn' : `${Math.abs(out).toFixed(2)} ${out > 0 ? 'out' : 'in'}`

  const [heldMax, setHeldMax] = useState<number>()
  const max = heldMax ?? drawingMax(frame?.value ?? 0)
  const rules = (
    <div className="rules">
      <Rule kind="drawing" label={current ? `${nameOf(current)} tolerance` : 'Tolerance'} value={frame?.value ?? 0} min={0} max={max} step={Number((max / 60).toPrecision(2))}
        disabled={!frame} spoken={`${formatMm(frame?.value ?? 0)} millimetres`}
        readout={frame && current ? <MmEntry className="readout" label={`${nameOf(current)} tolerance, typed`} value={frame.value} onChange={(value) => { send({ type: 'edit', frame: current, set: { value }, gesture: 'type' }) }} /> : <span className="reading">–</span>}
        onChange={(value) => { if (current) send({ type: 'edit', frame: current, set: { value }, gesture: `slide-${heldMax === undefined ? 'key' : 'hold'}` }) }}
        onHold={(on) => { setHeldMax(on ? max : undefined); if (on) dispatch({ type: 'settle' }) }} />
      <div className="made" role="group" aria-label={`The example ${names.part}, as made`}>
        <div className="made-views">
          {VIEWS.map(([name, words]) => <button key={name} type="button" aria-pressed={view === name} onClick={() => { setView(name); setShop(DESK) }}>{words}</button>)}
        </div>
        {view !== 'body' && (
          <Rule kind="part" label={small ? 'Hole size' : 'Hole size, as made'} value={size} min={pattern.size.min} max={pattern.size.max} step={0.005}
            spoken={`${formatMm(size)} millimetres`} readout={<span className="reading" aria-hidden="true">⌀{formatMm(size)}</span>}
            onChange={(value) => { setSize(value); setShop(DESK) }} />
        )}
        {view === 'place' && (
          <Rule kind="part" label={small ? 'Hole position' : 'Hole position, as made'} value={made.reach} min={0} max={1} step={0.02} ends={[small ? 'true' : 'true position', zone === undefined ? 'no limit' : small ? 'edge' : 'edge of zone']}
            spoken={zone === undefined ? 'Nothing on the drawing limits this' : `${formatMm((made.reach * zone) / 2)} millimetres off`}
            readout={<span className="reading" aria-hidden="true">{zone === undefined ? 'no limit' : `${((made.reach * zone) / 2).toFixed(2)} off`}</span>}
            onChange={(reach) => { vary({ reach }) }} />
        )}
        {view === 'lean' && (
          <Rule kind="part" label={small ? 'Hole lean' : 'Hole lean, as made'} value={made.lean} min={0} max={1} step={0.02} ends={['upright', leanMost === undefined ? 'no limit' : small ? 'most' : 'most allowed']}
            spoken={leanMost === undefined ? 'Nothing on the drawing limits this' : `${formatMm(made.lean * leanMost)} millimetres from end to end`}
            readout={<span className="reading" aria-hidden="true">{leanMost === undefined ? 'no limit' : `${(made.lean * leanMost).toFixed(2)}${small ? '' : ' lean'}`}</span>}
            onChange={(lean) => { vary({ lean }) }} />
        )}
        {view === 'body' && (
          <>
            <Rule kind="part" label={small ? 'Face A' : 'Face A, as made'} value={made.face} min={0} max={1} step={0.02} ends={['flat', small ? 'bowed' : 'most allowed']}
              spoken={`${formatMm(made.face * limits.face)} millimetres from flat`} readout={<span className="reading" aria-hidden="true">{(made.face * limits.face).toFixed(3)}{small ? '' : ' bow'}</span>}
              onChange={(face) => { vary({ face }) }} />
            <Rule kind="part" label={small ? 'Outline' : 'Outline, as made'} value={made.outline} min={-1} max={1} step={0.02} ends={['smallest', 'largest']}
              spoken={outlineWords} readout={<span className="reading" aria-hidden="true">{outlineWords}</span>}
              onChange={(outline) => { vary({ outline }) }} />
          </>
        )}
      </div>
    </div>
  )

  // The share accepted says nothing about a drawing that lets a bad cover through, so it is left out then.
  const { score, outcome } = result?.verdict ?? {}
  const reasons = outcome === 'sent-back' ? [...new Set(result?.verdict.rules.slice(0, 2).flatMap((hit) => pageFor(RULE_PAGES[hit.rule]) ?? []))] : []
  const shopSlip = noteShown && (
    <ShopSlip note={note} left={covered + (small ? 12 : 24)}
      small={score === undefined || outcome === 'jams' ? undefined : `Good parts accepted: ${Math.min(100, Math.round(score * 100))} of 100, from 2,000 random ones. How much they vary is our assumption, not factory data.`}>
      {reasons.map(({ page }) => <button key={page.id} type="button" className="read-more" onClick={() => { readPage(page.id) }}>Read about {/^[A-Z]{2}/.test(page.title) ? page.title : page.title.toLowerCase()}</button>)}
    </ShopSlip>
  )

  const benchView = (
    <Suspense fallback={<div className="bench waiting" />}>
      <Bench scene={scene} names={names} feature={feature} outline={outline} centers={centers} show={show} notes={notes} covered={covered} small={small} calm={calm}>
        {!film && arrangement !== 'phone' && shopSlip}
      </Bench>
    </Suspense>
  )

  return (
    <div className={`puzzle ${arrangement}${arrangement === 'phone' ? ` show-${phoneView}` : ''}`}>
      <header className="rail top">
        <h1>{puzzle.title}</h1>
        <p className="brief">{puzzle.brief}</p>
        <nav aria-label="Puzzle">
          <button type="button" disabled={!history.past.length} onClick={() => { send({ type: 'undo' }) }}>Undo</button>
          <button type="button" disabled={!history.future.length} onClick={() => { send({ type: 'redo' }) }}>Redo</button>
          <button type="button" aria-expanded={slip === 'tries'} disabled={!tries.length} onClick={() => { setSlip(slip === 'tries' ? undefined : 'tries') }}>Tries{tries.length ? ` (${tries.length})` : ''}</button>
          <button type="button" aria-expanded={slip === 'hint'} onClick={() => { setSlip(slip === 'hint' ? undefined : 'hint') }}>Hint</button>
          <button type="button" aria-expanded={slip === 'book'} onClick={() => { setSlip(slip === 'book' ? undefined : 'book') }}>Handbook{fresh > 0 && <span className="fresh">{fresh}<span> new</span></span>}</button>
          <a href="#/">{arrangement === 'phone' ? 'Puzzles' : 'All puzzles'}</a>
        </nav>
        {slip === 'book' && (
          <div className="header-slip book-slip" role="region" aria-label="In this puzzle">
            <h2>{fresh ? 'New in this puzzle' : 'In this puzzle'}</h2>
            <ul>
              {inPuzzle.map(({ page }) => <li key={page.id}><button type="button" onClick={() => { readPage(page.id) }}><PageSymbol symbol={page.symbol} size={28} />{page.title}{!read.includes(page.id) && <small>new</small>}</button></li>)}
            </ul>
            <button type="button" className="paper-button" onClick={() => { readPage() }}>Whole handbook</button>
            <button type="button" className="paper-button plain" onClick={() => { setSlip(undefined) }}>Close</button>
          </div>
        )}
        {slip === 'hint' && (
          <div className="header-slip" role="region" aria-label="Hints">
            <ol>{hints.slice(0, hintCount).map((h) => <li key={h}>{h}</li>)}</ol>
            {hintCount < hints.length && <button type="button" className="paper-button" onClick={() => { setHintCount(hintCount + 1) }}>Another hint</button>}
          </div>
        )}
        {slip === 'tries' && (
          <div className="header-slip" role="region" aria-label="Earlier tries">
            <ul className="tries">{[...tries].reverse().map((t, i) => <TryLine key={i} item={t} puzzle={entry} feature={feature} onRestore={() => { send({ type: 'replace', answer: t.answer }); setSlip(undefined) }} />)}</ul>
          </div>
        )}
      </header>
      {arrangement === 'phone' && (
        <div className="switch" role="group" aria-label="View">
          <button type="button" aria-pressed={phoneView === 'sheet'} onClick={() => { setPhoneView('sheet') }}>Drawing</button>
          <button type="button" aria-pressed={phoneView === 'bench'} onClick={() => { setPhoneView('bench') }}>Bench</button>
        </div>
      )}
      <main className={`table${film ? ' playing' : ''}`}>
        <div className="bench-side">{benchView}</div>
        <div className="paper" ref={paper}>
          <Sheet own={own} mate={mate} feature={feature} sheet={sheet} onSheet={setSheet} placing={Boolean(placing.frame)} selected={view === 'body' ? looked : current && `${current}-${feature}`} rings={rings} onAttach={attach}
            help={arrangement === 'wide' && help}
            onLook={(id) => { setView(view === 'body' && looked === id ? 'place' : 'body'); setLooked(id); if (!film) setShop(DESK); if (arrangement === 'phone') turnTo('bench') }}
            onSelect={(id) => { const name = tools.find((t) => id === `${t}-${feature}`); setPicked(name); setView(name === 'perpendicularity' ? 'lean' : 'place'); setPlacing({}) }}>
            {arrangement !== 'phone' && editor}
          </Sheet>
          {film && arrangement !== 'phone' && shopSlip}
        </div>
      </main>
      {book && <BookDialog id={book.id} onOpen={(id) => { setBook({ id }) }} onClose={() => { setBook(undefined); setRead(loadRead()) }} />}
      <footer className="rail bottom">
        {arrangement === 'phone' && <>{shopSlip}{!film && editor}</>}
        {film && pose ? <ReleaseBar names={names} timeline={film.timeline} time={play.time} playing={play.playing} left={step?.step.kind === 'scrap' ? undefined : pose.left} onSeek={play.seek} onToggle={play.toggle} onStep={play.step} /> : rules}
        <div className="send">
          {sendButton}
          <p>{!film && view === 'body' ? `Face drawn ${bodyFactor(limits.face)}× larger, outline ${bodyFactor(limits.outside + limits.inside)}×.` : `Errors drawn ${factor}× larger.`}{approved ? '' : ' Draft puzzle, not yet reviewed.'}</p>
        </div>
      </footer>
    </div>
  )
}

const RESULT: Record<Try['outcome'], (t: Try) => string> = {
  'sent-back': () => 'Sent back',
  jams: (t) => `Failed by ${formatMm(-(t.margin ?? 0))}`,
  wasteful: (t) => `Fits, ${Math.round((t.score ?? 0) * 100)} of 100 accepted`,
  solved: () => 'Solved',
}

function TryLine({ item, puzzle, feature, onRestore }: { item: Try; puzzle: Entry; feature: string; onRestore: () => void }) {
  const describe = (answer: Answer) => {
    const frames = controlsOn(answerToPart(puzzle.puzzle, answer), feature).map(frameWords)
    return [answer.count ? `${answer.count}X` : 'No count', ...(frames.length ? frames : ['no frame'])].join(', ')
  }
  return (
    <li>
      <b>{RESULT[item.outcome](item)}</b>
      <span>{describe(item.answer)}</span>
      <button type="button" className="paper-button" onClick={onRestore}>Put it back</button>
    </li>
  )
}
