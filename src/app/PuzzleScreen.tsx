import { type CSSProperties, useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { type Part, requireFeature, type Verdict } from '../engine'
import { formatMm } from '../drawing/format'
import type { AttachPoint } from '../drawing/PartDrawing'
import { SymbolIcon } from '../drawing/symbols'
import { isKit } from '../parts/machines'
import { answerToPart, ofThickness } from '../puzzle/load'
import { actFor } from './acts'
import { answerWords } from './answer-words'
import type { Chosen } from './acts/types'
import { type Change, change, type FrameName, same, start } from './attempt'
import { CountEntry, MmEntry } from './Entry'
import { FrameEditor, nameOf } from './FrameEditor'
import { useArrangement, useCalm, useSize } from './hooks'
import { pageFor, RULE_PAGES } from './handbook'
import type { Entry } from './puzzles'
import { reportLink } from './report'
import { Rule } from './Rule'
import { drawingMax } from './rule-scale'
import { loadProgress, storeProgress, type Try } from './save'
import { DESK, type Shop, useHandbook, useJudge, useShow, useSlip } from './screen-hooks'
import { BenchSide, HandbookDialog, type PhoneView, PhoneSwitch, PuzzleHeader, Result, SendBox, Show, TryLine } from './screen-parts'
import { Sheet, type SheetName } from './Sheet'
import { SizeEditor, SizeRules, sizesInOrder, ThicknessIcon } from './Size'

export function PuzzleScreen({ entry }: { entry: Entry }) {
  const { puzzle, approved } = entry
  const { problem, player, names } = puzzle
  const feature = problem.player.feature
  /** Everything that depends on what kind of feature the player controls. */
  const act = useMemo(() => actFor(puzzle), [puzzle])
  const arrangement = useArrangement()
  const calm = useCalm()

  // ---- the attempt ----
  const [saved] = useState(() => loadProgress(puzzle))
  const [history, dispatch] = useReducer(change, saved.draft, start)
  const [tries, setTries] = useState<readonly Try[]>(saved.tries)
  const [solved, setSolved] = useState(saved.solved)
  const [shop, setShop] = useState<Shop>(DESK)
  const [picked, setPicked] = useState<FrameName | 'size'>()
  const [placing, setPlacing] = useState<{ frame?: FrameName; attach?: AttachPoint }>({})
  const [sheet, setSheet] = useState<SheetName>('own')
  const [large, setLarge] = useState(false)
  /** The locked frame last picked on the drawing, while the rules show what it allows. */
  const [looked, setLooked] = useState<string>()
  // ---- the handbook ----
  const handbook = useHandbook(puzzle)
  const firstVisit = arrangement !== 'phone' && handbook.fresh === handbook.pages.length && !saved.tries.length && same(saved.draft, puzzle.startsFrom ?? {})
  const [slip, setSlip] = useSlip(firstVisit ? 'book' : undefined)
  const readPage = (id?: string) => { setSlip(undefined); handbook.open(id) }
  const [phoneView, setPhoneView] = useState<PhoneView>('sheet')
  const answer = history.present
  /** What a colleague drew, and whether it is still as they left it. */
  const { startsFrom } = puzzle
  const theirs = startsFrom !== undefined && same(answer, startsFrom)
  const own = useMemo(() => answerToPart(puzzle, answer), [puzzle, answer])
  const mate = problem.parts.find((p) => p.id !== problem.player.part)
  const machine = useMemo(() => puzzle.machine && { name: isKit(puzzle.machine) ? puzzle.machine.name : puzzle.names.mate, runs: puzzle.machine }, [puzzle])

  useEffect(() => { storeProgress(puzzle.id, { draft: answer, tries: [...tries], solved }) }, [puzzle.id, answer, tries, solved])

  const send = useCallback((action: Change) => {
    dispatch(action)
    setShop(DESK)
  }, [])

  /** Every datum on the drawing, and one letter that is not, so that a frame can go wrong. */
  const letters = useMemo(() => {
    const used = [...own.datumFeatures.map((d) => d.letter), ...own.features.flatMap((f) => (f.kind === 'edge' ? f.between ?? [] : []))]
    // Letters joined by a hyphen, such as A-B, go in one box of the frame.
    const joined = own.seating.filter((entry) => entry.includes('-'))
    return [...joined, ...own.datumFeatures.map((d) => d.letter), [...'ABCDEFGH'].find((l) => !used.includes(l)) ?? 'J']
  }, [own])
  const lockedView = (id: string) => {
    const control = own.controls.find((c) => c.id === id)
    return control ? act.viewOf(control.characteristic, true, control.target.feature) : home
  }
  const tools = player.tools as readonly FrameName[]
  /** Whether everything but the datums is agreed already. */
  const agreed = player.only === 'datums'
  /** The size limits, where the player may set them, and where they started. */
  const thick = ofThickness(puzzle)
  const sizeOf = (part: Part | undefined) => requireFeature(part ?? own, feature, thick ? 'slab' : 'cylinders').size
  const size = player.sets_size ? sizeOf(own) : undefined
  const placed = tools.filter((t) => answer[t])
  const tapped = own.features.some((f) => f.id === feature && f.kind === 'cylinders' && f.thread !== undefined)
  /** Whether the size limits are being changed, where the player may set them. Without any controls to pick, they always are. */
  const sizing = size !== undefined && (picked === 'size' || !tools.length)
  const current = sizing ? undefined : picked && picked !== 'size' && answer[picked] ? picked : placed[0]
  const frame = current && answer[current]
  const toleranceName = current && `${current.startsWith('profile') ? 'Profile' : nameOf(current)} tolerance`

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
    else if (to === 'size' && player.sets_size) {
      setPicked('size')
      setPlacing({})
    } else setPlacing(placing.attach === to ? {} : { attach: to })
  }

  /** On a phone the two views take turns, and the one that matters scrolls into sight. */
  const turnTo = (view: PhoneView) => {
    setPhoneView(view)
    document.querySelector('.switch')?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' })
  }

  // ---- the live view ----
  const home = act.views[0]?.id ?? ''
  const [view, setView] = useState(home)
  const ownView = act.views.find((v) => v.id === view)?.own ?? true
  const [chosen, setChosen] = useState<Chosen>({})
  // On a wide screen the drawing covers part of the bench. When little is left, the rules use their short names.
  const paper = useRef<HTMLDivElement>(null)
  const paperSize = useSize(paper)
  const covered = arrangement === 'wide' ? paperSize.width + 24 : 0
  const small = arrangement !== 'wide' || (covered > 0 && covered < 500)
  const desk = useMemo(() => act.desk(sizesInOrder(own), view, chosen, small), [act, own, view, chosen, small])

  // ---- the shop ----
  const judge = useJudge(problem)
  const release = () => {
    setPlacing({})
    setSlip(undefined)
    setShop({ at: 'judging' })
    judge(own, (verdict) => {
      const { outcome, margin, score } = verdict
      setShop({ at: 'back', drawing: own, verdict })
      setTries((old) => [...old.filter((t) => !same(t.answer, answer)), { answer, outcome, ...(margin !== undefined && { margin }), ...(score !== undefined && { score }) }].slice(-20))
      if (outcome === 'solved') setSolved(true)
      if (outcome === 'sent-back') setSheet('own')
      if (arrangement === 'phone') turnTo(outcome === 'sent-back' ? 'sheet' : 'bench')
    }, (message) => { setShop({ at: 'broken', message }) })
  }

  const noteOf = useCallback(({ drawing, verdict }: { drawing: Part; verdict: Verdict }) => act.verdict(verdict, drawing), [act])
  const show = useShow(act, shop, desk, calm, noteOf)
  const { result, film, note } = show

  const report = useMemo(() => reportLink(entry, answer, { verdict: result?.verdict, broken: shop.at === 'broken' ? shop.message : undefined }), [entry, answer, result, shop])

  const rings = useMemo(() => {
    if (result?.verdict.outcome !== 'sent-back') return []
    const frames = result.verdict.rules.flatMap((hit) => hit.control ?? [])
    const callout = !frames.length || result.verdict.rules.some((hit) => hit.rule === 'count-matches')
    return [...new Set([...frames, ...(callout ? ['callout'] : [])])]
  }, [result])

  // ---- keys ----
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // One thing at a time: what was picked first, then the large drawing.
        if (!placing.frame && !placing.attach && !slip) setLarge(false)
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
  }, [send, placing, slip, setSlip])

  // ---- parts of the page ----
  const advice = placing.frame ? act.whereTo
    : placing.attach ? `Now pick a control for the ${act.placeName(placing.attach)}.`
    : sizing ? 'Type the size limits, or slide them. The drawing changes as you go.'
    : agreed ? `${theirs ? 'A colleague drew this. ' : ''}You can only change the datums. Press one in the frame.`
    : !placed.length ? 'Pick a control below, then where it goes.'
    : `${theirs ? 'A colleague drew this. ' : ''}Change any box, or pick ${nameOf(current ?? placed[0] ?? 'position')} again to move it.`

  const sendButton = result && result.verdict.outcome !== 'sent-back'
    ? result.verdict.outcome === 'solved'
      ? <a className="brass" href="#/">All puzzles</a>
      : <button type="button" className="brass" onClick={() => { setShop(DESK); if (arrangement === 'phone') turnTo('sheet') }}>Fix the drawing</button>
    : <button type="button" className="brass" disabled={shop.at === 'judging'} onClick={release}>{shop.at === 'judging' ? 'Making it…' : 'Send to the shop'}</button>

  const help = <p className="help" aria-live="polite">{film ? '' : advice}</p>
  const count = act.counted && (
    <span className="count-group">
      <button type="button" className="count-label" aria-label="What is a count?" onClick={() => { readPage('pattern-count') }}>Count</button>
      <CountEntry className="count" label="How many holes this callout covers, such as 4X" value={answer.count} onChange={(value) => { send({ type: 'count', value }) }} />
    </span>
  )
  // Beside a single tool there is room for the count, which leaves the drawing more height.
  const besideTool = tools.length === 1
  const editor = (
    <div className="panel">
      {arrangement !== 'wide' && help}
      {!agreed && <div className="tools" role="group" aria-label="Controls">
        {size && (
          <button type="button" className="tool" aria-pressed={sizing && !placing.frame && !placing.attach} onClick={() => { setPlacing({}); setSheet('own'); setPicked('size') }}>
            {thick ? <ThicknessIcon /> : <span className="size-sign" aria-hidden="true">⌀</span>}{thick ? 'Thickness' : 'Size'}
          </button>
        )}
        {tools.map((name) => (
          <button key={name} type="button" className="tool" aria-pressed={placing.frame === name || (!placing.frame && !placing.attach && current === name)} data-placed={Boolean(answer[name])} onClick={() => { pickTool(name) }}>
            <SymbolIcon of={name} />{nameOf(name)}
          </button>
        ))}
        {besideTool && count}
        {current && <button type="button" className="tool plain" onClick={() => { send({ type: 'remove', frame: current }) }}>Remove</button>}
      </div>}
      <div className="editor-row">
        {!besideTool && count}
        {sizing && size
          ? <SizeEditor size={size} thick={thick} send={send} />
          : current && frame
          ? <FrameEditor name={current} frame={frame} letters={letters} send={send} onRead={readPage} tapped={tapped} agreed={agreed} />
          : <span className="frame-empty">No frame yet</span>}
      </div>
    </div>
  )

  const wordsOf = (drawn: Try['answer']) => answerWords(puzzle, drawn, act.counted, act.placeName)
  const restore = (to: Try['answer']) => { send({ type: 'replace', answer: to }); setSlip(undefined) }

  const [heldMax, setHeldMax] = useState<number>()
  const max = heldMax ?? drawingMax(frame?.value ?? 0)
  const settle = (on: boolean) => { if (on) dispatch({ type: 'settle' }) }
  const rules = (
    <div className="rules">
      {sizing && size ? <SizeRules size={size} start={sizeOf(problem.parts.find((p) => p.id === problem.player.part))} thick={thick} small={small} send={send} /> : !agreed && <Rule kind="drawing" label={toleranceName ?? 'Tolerance'} value={frame?.value ?? 0} min={0} max={max} step={Number((max / 60).toPrecision(2))}
        disabled={!frame} spoken={`${formatMm(frame?.value ?? 0)} millimetres`}
        readout={frame && current ? <MmEntry className="readout" label={`${toleranceName ?? ''}, typed`} value={frame.value} onChange={(value) => { send({ type: 'edit', frame: current, set: { value }, gesture: 'type' }) }} /> : <span className="reading">–</span>}
        onChange={(value) => { if (current) send({ type: 'edit', frame: current, set: { value }, gesture: `slide-${heldMax === undefined ? 'key' : 'hold'}` }) }}
        onHold={(on) => { setHeldMax(on ? max : undefined); settle(on) }} />}
      {current && frame?.unequal !== undefined && (
        <Rule kind="drawing" label={small ? 'Outside' : 'Share outside, after U'} value={Math.min(frame.unequal, frame.value)} min={0} max={Math.max(frame.value, 0.001)} step={Number((Math.max(frame.value, 0.001) / 60).toPrecision(2))}
          spoken={`${formatMm(frame.unequal)} millimetres outside the true profile`} readout={<span className="reading" aria-hidden="true">{formatMm(frame.unequal)}</span>}
          onChange={(unequal) => { send({ type: 'edit', frame: current, set: { unequal }, gesture: 'slide-unequal' }) }}
          onHold={settle} />
      )}
      {current && frame?.projected !== undefined && (
        <Rule kind="drawing" label={small ? 'Height' : 'Height of the zone, after P'} value={Math.min(frame.projected, 24)} min={0} max={24} step={0.5}
          spoken={`${formatMm(frame.projected)} millimetres above the face`} readout={<span className="reading" aria-hidden="true">{formatMm(frame.projected)}</span>}
          onChange={(projected) => { send({ type: 'edit', frame: current, set: { projected }, gesture: 'slide-projected' }) }}
          onHold={settle} />
      )}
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

  const reasons = result?.verdict.outcome === 'sent-back' ? [...new Set(result.verdict.rules.slice(0, 2).flatMap((hit) => pageFor(RULE_PAGES[hit.rule]) ?? []))] : []
  const shopSlip = note && (
    <Result note={note} verdict={result?.verdict} left={covered + (small ? 12 : 24)} report={report}>
      {reasons.map(({ page }) => <button key={page.id} type="button" className="read-more" onClick={() => { readPage(page.id) }}>Read about {/^[A-Z]{2}/.test(page.title) ? page.title : page.title.toLowerCase()}</button>)}
    </Result>
  )

  const readings = Object.fromEntries(desk.sliders.map(({ key, readout }) => [key, readout]))
  return (
    <div className={`puzzle ${arrangement}${arrangement === 'phone' ? ` show-${phoneView}` : ''}${large ? ' large' : ''}`}>
      <PuzzleHeader entry={entry} arrangement={arrangement} slip={slip} onSlip={setSlip} handbook={handbook} tries={{ count: tries.length, lines: (tries.length > 0 || startsFrom) && <>
        {[...tries].reverse().map((t, i) => <TryLine key={i} title={RESULT[t.outcome](t)} words={wordsOf(t.answer)} onRestore={() => { restore(t.answer) }} />)}
        {startsFrom && <TryLine title="As a colleague drew it" words={wordsOf(startsFrom)} onRestore={() => { restore(startsFrom) }} />}
      </> }}>
        <button type="button" disabled={!history.past.length} onClick={() => { send({ type: 'undo' }) }}>Undo</button>
        <button type="button" disabled={!history.future.length} onClick={() => { send({ type: 'redo' }) }}>Redo</button>
      </PuzzleHeader>
      {arrangement === 'phone' && <PhoneSwitch view={phoneView} onView={setPhoneView} />}
      <main className={`table${film ? ' playing' : ''}`}>
        <BenchSide scene={show.scene} part={names.part} notes={show.notes} readings={readings} covered={covered} small={small} calm={calm}>
          {!film && arrangement !== 'phone' && shopSlip}
        </BenchSide>
        <div className="paper" ref={paper}>
          <Sheet own={own} mate={mate} machine={machine} feature={feature} sheet={sheet} onSheet={setSheet} large={large && (arrangement === 'phone' ? 'scrolls' : 'fits')} onLarge={setLarge} placing={Boolean(placing.frame)} selected={ownView ? sizing ? 'size' : current && `${current}-${feature}` : looked} sizable={Boolean(size)} framed={tools.length > 0} rings={rings} onAttach={agreed ? undefined : attach}
            help={arrangement === 'wide' && help}
            onLook={(id) => { setLarge(false); setView(looked === id && !ownView ? home : lockedView(id)); setLooked(id); if (!film) setShop(DESK); if (arrangement === 'phone') turnTo('bench') }}
            onSelect={(id) => { const name = tools.find((t) => id === `${t}-${feature}`); setPicked(name); setView(name ? act.viewOf(name, false) : home); setPlacing({}) }}>
            {arrangement !== 'phone' && editor}
          </Sheet>
          {film && !large && arrangement !== 'phone' && shopSlip}
        </div>
      </main>
      <HandbookDialog handbook={handbook} />
      <footer className="rail bottom">
        {arrangement === 'phone' && <>{shopSlip}{!film && editor}</>}
        {film ? <Show act={act} show={show} /> : rules}
        <SendBox scale={(film ?? desk).scale} approved={approved} report={report}>{sendButton}</SendBox>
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
