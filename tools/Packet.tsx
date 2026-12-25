import type { ReactNode } from 'react'
import { answerToParts, type Puzzle, type Quote } from '../src/puzzle/load'
import type { Page } from '../src/handbook/schema'
import type { Drawn } from '../src/puzzle/schema'
import { controlsOn, createJudge, type Part, rules, type Verdict } from '../src/engine'
import { CalloutPicture } from '../src/drawing/CalloutPicture'
import { formatMm } from '../src/drawing/format'
import { PartDrawing, shapeOf } from '../src/drawing/PartDrawing'
import { describeAnswer, describeDrawn } from './describe'
import { explain } from './explain'
import type { ReviewedPage } from './files'
import type { Form, Sweep } from './sweep'
import { percent, values } from './words'

const REPOSITORY = 'https://github.com/jackhale98/virtual-condition'
const OUTCOME = { 'sent-back': 'Sent back', jams: 'Jams', wasteful: 'Wasteful', solved: 'Solved' } as const
const KIND = { standard: 'Not allowed', incomplete: 'Not finished', input: 'Unusable number', unsupported: 'Not judged yet' } as const

const Section = ({ title, children }: { title: string; children: ReactNode }) => <section><h2>{title}</h2>{children}</section>

function Drawings({ puzzle }: { puzzle: Puzzle }) {
  const { problem } = puzzle
  const own = [{ ...problem.player, reference: problem.reference }, ...problem.also ?? []]
  const mine = (id: string) => own.find((o) => o.part === id)?.features
  const parts = [...own.map((o) => o.reference), ...problem.parts.filter((p) => !mine(p.id))]
  if (parts.every(shapeOf)) {
    return <div className="side-by-side">{parts.map((part) => <figure key={part.id}><PartDrawing part={part} width={440} height={370} {...(mine(part.id) && { own: mine(part.id) ?? [] })} /><figcaption>The {part.id.replaceAll('-', ' ')}{mine(part.id) ? ', with the reference answer in blue' : ', locked'}</figcaption></figure>)}</div>
  }
  return (
    <>
      <p className="aside">The game cannot draw this shape yet, so here is every callout instead.</p>
      <div className="side-by-side">{parts.map((part) => <Callouts key={part.id} part={part} />)}</div>
    </>
  )
}

function Callouts({ part }: { part: Part }) {
  return (
    <table>
      <caption>The {part.id}</caption>
      <thead><tr><th>Feature</th><th>Datum</th><th>Callout</th></tr></thead>
      <tbody>{part.features.map((f) => (
        <tr key={f.id}>
          <td>{f.id.replaceAll('-', ' ')}</td>
          <td>{part.datumFeatures.find((d) => d.feature === f.id)?.letter}</td>
          <td>{('size' in f || controlsOn(part, f.id).length > 0) && <CalloutPicture part={part} feature={f.id} size={15} />}</td>
        </tr>
      ))}</tbody>
    </table>
  )
}

function Worked({ puzzle, answer, verdict }: { puzzle: Puzzle; answer: Drawn; verdict: Verdict }) {
  const calculations = explain(puzzle.problem, ...answerToParts(puzzle, answer))
  return calculations.map((c, i) => (
    <div key={c.asks} className="worked">
      <p>{c.asks}</p>
      <table className="sums"><tbody>
        {c.steps.map((s) => <tr key={s.says + s.sum}><td>{s.says}</td><td>{s.sum}</td></tr>)}
      </tbody></table>
      <p><strong>Margin {formatMm(c.margin)}</strong>, {c.means}. {Math.abs(c.margin) < 1e-9 ? 'Nothing is left over, so this is the loosest value that always works.' : ''}</p>
      <p className="aside">The game works this out twice: with this formula, and by searching for the worst legal part without it. The search found {formatMm((verdict.needs?.[i]?.worst ?? verdict.worst)?.margin ?? NaN)}.</p>
    </div>
  ))
}

function Forms({ forms }: { forms: readonly Form[] }) {
  return (
    <table>
      <thead><tr><th>Answer</th><th>Solves for v of</th><th>Works but wasteful for v of</th><th>Fails from</th><th>Best score</th></tr></thead>
      <tbody>{forms.map((f) => (
        <tr key={f.words} className={f.solved ? 'solves' : ''}><td>{f.words}</td><td>{values(f.solved)}</td><td>{values(f.wasteful)}</td><td>{f.jamsFrom === undefined ? '–' : formatMm(f.jamsFrom)}</td><td>{percent(f.bestScore)}</td></tr>
      ))}</tbody>
    </table>
  )
}

const mayDo = ({ tools, sets_size }: { tools: readonly string[]; sets_size?: boolean | undefined }) =>
  (tools.length ? `may use ${tools.map((t) => t.replaceAll('-', ' ')).join(', ')}${sets_size ? ', and sets the size limits' : ''}` : 'only sets the size limits')

const record = (content: string) => `status: approved\nreviewer: Your name\ndate: ${new Date().toISOString().slice(0, 10)}\ncontent: "${content}"`

function Approve({ path, content }: { path: string; content: string }) {
  return (
    <div className="approve">
      <p>Open <a href={`${REPOSITORY}/edit/main/${path}`}>{path}</a>, replace the <code>status</code> line with these lines, and put your name in:</p>
      <pre>{record(content)}</pre>
    </div>
  )
}

/** What the live example on a page is made of. */
const on = (example: Page['example']) => ('pin' in example ? `a ⌀${formatMm(example.pin.size.min)} to ⌀${formatMm(example.pin.size.max)} pin` : 'edge' in example
  ? `a ${example.edge.size.map(formatMm).join(' × ')} plate with an R${formatMm(example.edge.radius)} corner`
  : 'shaft' in example ? `a ⌀${formatMm(example.shaft.size.min)} to ⌀${formatMm(example.shaft.size.max)} surface between two journals`
  : 'bore' in example ? `a ⌀${formatMm(example.bore.size.min)} to ⌀${formatMm(example.bore.size.max)} bore in a ${example.bore.part === 'boss' ? `⌀${formatMm(example.bore.boss.min)} to ⌀${formatMm(example.bore.boss.max)} boss` : 'housing'}`
  : 'bores' in example ? `two ⌀${formatMm(example.bores.size.min)} to ⌀${formatMm(example.bores.size.max)} bores in a housing, the first of them datum D`
  : 'pushed' in example ? `a ${example.pushed.plate.map(formatMm).join(' × ')} plate with a ⌀${formatMm(example.pushed.size.min)} to ⌀${formatMm(example.pushed.size.max)} hole, whose end is out of square by as much as it may be`
  : 'halves' in example ? `two halves, each with an R${formatMm(example.halves.radius)} groove, that close around a ⌀${formatMm(example.halves.around.min)} to ⌀${formatMm(example.halves.around.max)} shaft`
  : 'row' in example ? `${example.row.count} blocks in a row, each ${formatMm(example.row.size.min)} to ${formatMm(example.row.size.max)} thick, with ${formatMm(example.row.room.min)} to ${formatMm(example.row.room.max)} of room allowed`
  : 'round' in example ? `a ⌀${formatMm(example.round.size.min)} to ⌀${formatMm(example.round.size.max)} ${example.round.part}${example.round.into === undefined ? '' : ` in a ⌀${formatMm(example.round.into)} hole`}`
  : 'screws' in example ? `two ${example.screws.thread} threads, with a part up to ${formatMm(example.screws.through)} thick on top whose holes leave ⌀${formatMm(example.screws.opening)} open`
  : 'lowered' in example ? `${example.lowered.thread} studs that stand ${formatMm(example.lowered.stands)} out of a flange, under a cover whose holes leave ⌀${formatMm(example.lowered.opening)} open and that has a lip up to ${formatMm(example.lowered.lip)} high`
  : 'gap' in example ? `a ⌀${formatMm(example.gap.wheel)} wheel that turns within ${formatMm(example.gap.runout)}, in an opening of ⌀${formatMm(example.gap.opening.min)} to ⌀${formatMm(example.gap.opening.max)}, with a gap of ${formatMm(example.gap.room.min)} to ${formatMm(example.gap.room.max)} allowed`
  : 'skin' in example ? `J ↔ K of a ${formatMm(example.skin.long)} long panel with an R${formatMm(example.skin.radius)} skin and K at ${formatMm(example.skin.meets)}, with ${describeAnswer(example.next, false)} on K ↔ L`
  : 'flat' in example ? `a ${example.flat.part}, ${formatMm(example.flat.size.min)} to ${formatMm(example.flat.size.max)} thick`
  : `⌀${formatMm(example.holes.size.min)} to ⌀${formatMm(example.holes.size.max)} holes${example.bolt ? `, with M${formatMm(example.bolt)} bolts through two of these plates` : ''}`)

function Pages({ pages }: { pages: readonly ReviewedPage[] }) {
  return pages.map(({ page, review, content }) => {
    const approved = /^status: approved/m.test(review)
    const callout = 'pin' in page.example ? '' : `${describeAnswer(page.example.callout, false)}, on `
    const example = `${callout}${on(page.example)}`
    return (
      <details key={page.id} id={page.id} open={!approved}>
        <summary>{page.title}{approved ? ', approved' : ', draft'}</summary>
        <p>{page.says}</p>
        <h3>When to use it</h3>
        <ul>{page.use.map((u) => <li key={u}>{u}</li>)}</ul>
        <h3>Often mixed up with</h3>
        <ul>{page.mixed_up.map((m) => <li key={m.with}><b>{m.with}.</b> {m.but}</li>)}</ul>
        <h3>Its live example</h3>
        <p>{example.charAt(0).toUpperCase() + example.slice(1)}. {page.example.try} <a href={`../#/handbook/${page.id}`}>See it in the game</a></p>
        {!approved && <Approve path={`handbook/${page.id}/review.yaml`} content={content} />}
      </details>
    )
  })
}

/** Every handbook page together. Some, such as Rule #1, belong to no puzzle, so no other packet has them. */
export const HandbookPacket = ({ pages }: { pages: readonly ReviewedPage[] }) => (
  <main>
    <header>
      <p>Review packet</p>
      <h1>Handbook</h1>
      <p className="brief">Please check each page against your copy of the standard. Each one is approved by itself, with the lines at its end.</p>
    </header>
    <Pages pages={pages} />
  </main>
)

/** Every half that the first drawing turned down, and what two like it do. */
function Pallet({ puzzle: { problem }, rejects }: { puzzle: Puzzle; rejects: readonly number[] }) {
  const need = problem.requirements.find((r) => r.type === 'closes-on')
  const groove = problem.reference.features.find((f) => f.kind === 'cradle')
  if (!need || !groove) return null
  const { size, play } = need
  return (
    <>
      <p>The drawing it starts from turned all of these down. The reference answer takes back those that work, and no others.</p>
      <table>
        <thead><tr><th>Half</th><th>Its groove</th><th>Room between two like it</th><th>With the largest and the smallest one</th></tr></thead>
        <tbody>{rejects.map((offset, i) => {
          const room = 2 * (groove.radius - offset)
          const [tight, loose] = [room - size.max, room - size.min]
          const fails = tight < -1e-9 ? 'Stay open' : loose > play + 1e-9 ? 'Rattles' : undefined
          return <tr key={i} className={fails ? '' : 'solves'}><td>{i + 1}</td><td>{formatMm(Math.abs(offset))} {offset > 0 ? 'toward the motor' : 'away from it'}</td><td>⌀{formatMm(room)}</td><td>{fails ?? 'Works'}, {formatMm(tight)} and {formatMm(loose)} of the {formatMm(play)} it may have</td></tr>
        })}</tbody>
      </table>
    </>
  )
}

/** What each shop offers, what becomes of it, and a part that proves what is wrong with it. */
function Quotes({ puzzle, quotes, judged }: { puzzle: Puzzle; quotes: readonly Quote[]; judged: (answer: Drawn) => Verdict }) {
  const role = { solved: 'The one to order from', jams: 'Lets through parts that fail', wasteful: 'Turns down parts that would have worked', 'sent-back': 'Sent back' }
  const made = ({ worst, rejected }: Verdict) => {
    const state = worst?.type === 'min-wall' && !rejected ? worst.state : rejected?.kind === 'cylinders' ? rejected.cylinders[0] : undefined
    return state && `⌀${formatMm(state.size)}, ${formatMm(Math.max(...state.ends.map((e) => Math.hypot(...e))))} off`
  }
  return (
    <>
      <p>The player orders from one shop, and has to show a part that proves what is wrong with each of the other two. A wrong reason does not solve it.</p>
      <table>
        <thead><tr><th>Shop</th><th>Its callout</th><th>What it is</th><th>For example</th></tr></thead>
        <tbody>{quotes.map(({ from, answer }) => {
          const verdict = judged(answer)
          return <tr key={from} className={verdict.outcome === 'solved' ? 'solves' : ''}><td>{from}</td><td>{describeDrawn(puzzle, answer)}</td><td>{role[verdict.outcome]}</td><td>{verdict.outcome === 'solved' ? '' : made(verdict)}</td></tr>
        })}</tbody>
      </table>
      {quotes.map(({ from, answer }) => <details key={from}><summary>The sum for {from}</summary><Worked puzzle={puzzle} answer={answer} verdict={judged(answer)} /></details>)}
    </>
  )
}

export type PacketProps = { puzzle: Puzzle; sweep: Sweep; content: string; status: string; questions: readonly string[]; pages: readonly ReviewedPage[]; missing: readonly string[] }

/** Everything the reviewer needs to approve a puzzle or send it back, on one page. */
export function Packet({ puzzle, sweep, content, status, questions, pages, missing }: PacketProps) {
  const judge = createJudge(puzzle.problem)
  const judged = (answer: Drawn) => judge(...answerToParts(puzzle, answer))
  const { reference, expect } = puzzle
  const used = new Set([...sweep.sentBack.map((s) => s.rule), ...expect.flatMap((e) => e.rule ?? [])])
  const [single, double] = [sweep.forms.filter((f) => f.exact), sweep.forms.filter((f) => !f.exact)]
  return (
    <main>
      <header>
        <p>Review packet, {status.replace('-', ' ')}</p>
        <h1>{puzzle.title}</h1>
        <p className="brief">{puzzle.brief}</p>
        <p className="aside">{puzzle.id}. {puzzle.problem.also ? puzzle.own.map((o) => `On the ${o.part.replaceAll('-', ' ')} the player ${mayDo(o)}.`).join(' ') : `The player ${puzzle.quotes ? 'draws nothing, and chooses between three quotes' : mayDo(puzzle.player)}.`}</p>
      </header>

      {questions.length > 0 && <Section title="For you to decide"><ol>{questions.map((q) => <li key={q}>{q}</li>)}</ol></Section>}

      <Section title="The drawing, with the answer on it"><Drawings puzzle={puzzle} /></Section>

      {puzzle.quotes && <Section title="The three quotes"><Quotes puzzle={puzzle} quotes={puzzle.quotes} judged={judged} /></Section>}

      {puzzle.startsFrom && (
        <Section title="The drawing it starts from">
          <p className="answer">{describeDrawn(puzzle, puzzle.startsFrom)}</p>
          <p>A colleague drew this, and the player has to find what is wrong with it.</p>
          {judged(puzzle.startsFrom).outcome === 'sent-back' ? <p>The shop sends it back.</p> : <Worked puzzle={puzzle} answer={puzzle.startsFrom} verdict={judged(puzzle.startsFrom)} />}
        </Section>
      )}

      <Section title="Why this answer">
        <p className="answer">{describeDrawn(puzzle, reference)}</p>
        <Worked puzzle={puzzle} answer={reference} verdict={judged(reference)} />
      </Section>

      {puzzle.rejects && <Section title="The pallet of rejects"><Pallet puzzle={puzzle} rejects={puzzle.rejects} /></Section>}

      <Section title="Every answer found that always works">
        <p>The sweep tried {sweep.tried.toLocaleString('en')} answers: {puzzle.quotes ? 'the quotes, because the player cannot draw anything else' : puzzle.player.only ? 'no datum, one, two or three of them, in every order' : 'different values, modifiers, datums, counts and places to attach the frame'}. An answer that solves the puzzle always works and accepts at least {percent(puzzle.problem.solvedAt)} of the good parts that the reference answer does.</p>
        <Forms forms={single} />
        {double.length > 0 && (
          <details>
            <summary>With a second frame added ({double.length} that work, {double.filter((f) => f.solved).length} that solve it)</summary>
            <p className="aside">Only a few values were tried for these, so the ranges are not exact.</p>
            <Forms forms={double} />
          </details>
        )}
      </Section>

      <Section title="Answers a player might give">
        <table>
          <thead><tr><th>Answer</th><th>What happens</th><th>Margin</th><th>Score</th><th>Rule</th></tr></thead>
          <tbody>{expect.map((e) => {
            const v = judged(e.answer)
            return <tr key={describeDrawn(puzzle, e.answer)}><td>{describeDrawn(puzzle, e.answer)}</td><td>{OUTCOME[v.outcome]}</td><td>{v.margin === undefined ? '' : formatMm(v.margin)}</td><td>{v.outcome === 'wasteful' || v.outcome === 'solved' ? percent(v.score ?? 0) : ''}</td><td>{e.rule}</td></tr>
          })}</tbody>
        </table>
      </Section>

      <Section title="What the shop says when it sends a drawing back">
        {puzzle.quotes ? <p>None. The player chooses a finished drawing, and all of them are complete.</p> : <><p>These are the rules that came up in the sweep. Please check each one against your copy of the standard.</p><table>
          <thead><tr><th>What the player reads</th><th>Kind</th><th>For example</th><th>Clause</th></tr></thead>
          <tbody>{rules.filter((r) => used.has(r.id)).map((r) => (
            <tr key={r.id}><td>{r.message}<br /><code>{r.id}</code></td><td>{KIND[r.kind]}</td><td>{sweep.sentBack.find((s) => s.rule === r.id)?.example}</td><td>{r.clause.status === 'confirmed' ? r.clause.number : 'Not confirmed'}</td></tr>
          ))}</tbody>
        </table></>}
      </Section>

      <Section title="Hints, in order"><ol>{puzzle.hints.map((h) => <li key={h}>{h}</li>)}</ol></Section>

      <Section title="Handbook pages">
        {missing.length > 0 && <p>Still to be written: {missing.join(', ')}.</p>}
        <Pages pages={pages} />
      </Section>

      <Section title="Checklist">
        <ul className="checks">{[
          'The brief says what the part must do, and can only be read one way.',
          'The drawing is complete and correct, apart from what the player adds.',
          'I worked the calculation myself and got the same margin.',
          'Every answer listed as working should work, and no good answer is missing.',
          'Each mistake is sent back for the right reason, in words that are true to Y14.5-2018.',
          'The hints lead to the answer without giving it away.',
          'The handbook pages are correct.',
        ].map((line) => <li key={line}><label><input type="checkbox" /> {line}</label></li>)}</ul>
      </Section>

      <Section title="Your decision">
        <p><b>To approve.</b> The mark in the last line ties your approval to this version. If the puzzle, a judgement or the words of a rule change later, the build stops until it is reviewed again.</p>
        <Approve path={`puzzles/${puzzle.id}/review.yaml`} content={content} />
        <p><b>To ask for changes.</b> Set <code>status: changes-requested</code> in the same file and add a <code>notes:</code> line, or simply say what is wrong.</p>
      </Section>
    </main>
  )
}
