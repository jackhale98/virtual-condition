import { formatMm, HIGHEST } from '../drawing/format'
import { ModifierIcon, SymbolIcon } from '../drawing/symbols'
import { usualForm } from '../puzzle/load'
import { type Edit, type FrameName, type FrameSpec, type Settle, swapped } from './attempt'
import { Choice, Option } from './Choice'
import { MmEntry } from './Entry'

type Modifier = 'M' | 'L' | undefined
const TOLERANCE: [Modifier, string][] = [[undefined, 'No modifier (RFS)'], ['M', 'At MMC'], ['L', 'At LMC']]
const BOUNDARY: [Modifier, string][] = [[undefined, 'No modifier (RMB)'], ['M', 'At MMB'], ['L', 'At LMB']]
const icon = (m: Modifier) => (m ? <ModifierIcon letter={m} /> : <span className="nothing">–</span>)

export const nameOf = (frame: FrameName): string => {
  const words = frame.replaceAll('-', ' ')
  return words.charAt(0).toUpperCase() + words.slice(1)
}

type Props = { name: FrameName; frame: FrameSpec; letters: readonly string[]; send: (edit: Edit | Settle) => void; onRead: (page: string) => void; /** Where the zone can stand above the face, because the frame is on tapped holes: how high that starts. */ heights?: { first: number } | undefined; /** Whether everything but the datums is agreed already. */ agreed?: boolean }

/** The feature control frame the player is working on, large enough to use with a finger. */
export function FrameEditor({ name, frame, letters, send, onRead, heights, agreed = false }: Props) {
  // A frame from a puzzle file says nothing of the ⌀ where it is as usual.
  const { value, modifier, datums, diameter = usualForm(name).diameter, unequal, projected } = frame
  const moved = unequal !== undefined
  const raised = projected !== undefined
  const set = (changes: Extract<Edit, { type: 'edit' }>['set'], gesture?: string) => { send({ type: 'edit', frame: name, set: changes, ...(gesture && { gesture }) }) }
  const setDatum = (index: number, datum?: FrameSpec['datums'][number]) => {
    set({ datums: datum ? datums.map((d, i) => (i === index ? datum : d)) : datums.filter((_, i) => i !== index) })
  }
  return (
    <div className="frame-editor" role="group" aria-label={`${nameOf(name)} frame`}>
      <button type="button" className="cell about" aria-label={`What is ${name}?`} title={`What is ${name}?`} onClick={() => { onRead(name) }}><SymbolIcon of={name} size={30} /></button>
      {agreed ? <span className="cell fixed">{diameter && '⌀'}{formatMm(value)}{modifier && <ModifierIcon letter={modifier} />}</span> : <>
      <button type="button" className={`cell${diameter ? '' : ' off'}`} aria-pressed={diameter} aria-label="Diameter symbol" title="Diameter symbol" onClick={() => { set({ diameter: !diameter }) }}>⌀</button>
      <MmEntry className="cell value" label={`${nameOf(name)} tolerance in mm`} value={value} onChange={(v) => { set({ value: v }, 'type') }} />
      <Choice label={`Material condition: ${TOLERANCE.find(([m]) => m === modifier)?.[1] ?? ''}`} className={`cell${modifier ? '' : ' off'}`} face={icon(modifier)}>
        {(close) => (
          <>
            {TOLERANCE.map(([m, words]) => (
              <Option key={words} on={m === modifier} onPick={() => { set({ modifier: m }); close() }}>{icon(m)}{words}</Option>
            ))}
            <Option onPick={() => { close(); onRead('mmc') }}><span className="nothing">?</span>What do these mean?</Option>
          </>
        )}
      </Choice>
      {name.startsWith('profile') && <button type="button" className={`cell${moved ? '' : ' off'}`} aria-pressed={moved} aria-label="Unequally disposed" title="Unequally disposed" onClick={() => { set({ unequal: moved ? undefined : value / 2 }) }}><ModifierIcon letter="U" /></button>}
      {moved && <MmEntry className="cell value" label="How much of the tolerance is outside the true profile, in mm" value={unequal} onChange={(v) => { set({ unequal: v }, 'type-unequal') }} />}
      {name === 'position' && (heights || raised) && <button type="button" className={`cell${raised ? '' : ' off'}`} aria-pressed={raised} aria-label="Projected tolerance zone" title="Projected tolerance zone" onClick={() => { set({ projected: raised ? undefined : heights?.first }) }}><ModifierIcon letter="P" /></button>}
      {raised && <MmEntry className="cell value" most={HIGHEST} label="How far the zone stands above the face, in mm" value={projected} onChange={(v) => { set({ projected: v }, 'type-projected') }} />}
      </>}
      {/* They go on to a second row together. */}
      <span className="datums">
        {datums.map((datum, i) => (
          <Choice key={i} label={`Datum ${datum.letter}`} className="cell" face={<>{datum.letter}{datum.boundary && <ModifierIcon letter={datum.boundary} size={24} />}</>}>
            {(close) => (
              <>
                <span className="option-row">{letters.map((letter) => <Option key={letter} on={letter === datum.letter} onPick={() => { if (agreed) { set({ datums: swapped(datums, i, letter) }); close() } else setDatum(i, { ...datum, letter }) }}>{letter}</Option>)}</span>
                {!agreed && BOUNDARY.map(([m, words]) => (
                  <Option key={words} on={m === datum.boundary} onPick={() => { setDatum(i, { letter: datum.letter, ...(m && { boundary: m }) }); close() }}>{icon(m)}{words}</Option>
                ))}
                <Option onPick={() => { setDatum(i); close() }}>Remove datum</Option>
              </>
            )}
          </Choice>
        ))}
        {datums.length < 3 && (
          <Choice label="Add a datum" className="cell off" face={<span className="add">+</span>}>
            {(close) => <span className="option-row">{letters.filter((l) => !agreed || !datums.some((d) => d.letter === l)).map((letter) => <Option key={letter} onPick={() => { set({ datums: [...datums, { letter }] }); close() }}>{letter}</Option>)}</span>}
          </Choice>
        )}
      </span>
    </div>
  )
}
