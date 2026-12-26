import { type ReactNode, useRef } from 'react'
import { textWidth, wordWidth } from '../drawing/glyphs'
import { useSize } from './hooks'
import { ticks } from './rule-scale'
import { useThumb } from './thumb'

type Props = {
  /** The drawing's rule is white with a blue pointer. The part's rules are boxwood with a dark bar. */
  kind: 'drawing' | 'part'
  label: string
  value: number
  min: number
  max: number
  step: number
  /** Shown at the right of the label: the value, or a box to type it in. */
  readout: ReactNode
  /** Words for the two ends, in place of numbers. */
  ends?: readonly [string, string]
  /** What a screen reader says for the value. */
  spoken: string
  disabled?: boolean
  onChange: (value: number) => void
  onHold?: (held: boolean) => void
}

/** Half the width of the slider's invisible thumb, so the drawn pointer sits exactly under the finger. */
const INSET = 24
/** The size of the numbers on a rule, as in app.css. */
const TEXT = 15.5
/** What the ends of a rule are called where there is no room for the whole word. */
const SHORTER: Readonly<Record<string, string>> = {
  smallest: 'small', largest: 'large', thinnest: 'thin', thickest: 'thick', closest: 'close', widest: 'wide', closer: 'near', further: 'far', 'furthest in': 'far in',
}

/** A browser counts steps in exact decimals. The last bits of a divided step would leave the slider one step short of its end. */
const exactly = (step: number) => Number(step.toFixed(6))

export function Rule({ kind, label, value, min, max, step, readout, ends, spoken, disabled = false, onChange, onHold }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const { width } = useSize(box)
  const thumb = useThumb(onChange)
  const at = (v: number) => INSET + ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (width - 2 * INSET)
  const all = ends ? step === 1 ? ticks(min, max, 1) : Array.from({ length: 11 }, (_, i) => ({ value: min + ((max - min) * i) / 10, label: i % 5 === 0 ? ' ' : undefined })) : ticks(min, max, step)
  // On a narrow rule the small ticks would run together.
  const marks = width < 6 * all.length ? all.filter((t) => t.label) : all
  const x = at(value)
  // A narrow rule leaves numbers out, evenly.
  const numbered = marks.filter((t) => t.label)
  const wide = (words: string) => textWidth(words, TEXT)
  const room = Math.max(50, ...numbered.map((t) => wide(t.label ?? '') + 9))
  const every = Math.max(1, Math.ceil((room * (numbered.length - 1)) / Math.max(1, width - 2 * INSET)))
  /** Keeps a long number on the rule. */
  const on = (t: { value: number; label?: string | undefined }) => { const half = wide(t.label ?? '') / 2 + 5; return Math.max(half, Math.min(width - half, at(t.value))) }
  // Words that would run into each other move out to the ends, then get shorter, and at last smaller.
  const both = (words: readonly string[]) => words.reduce((sum, w) => sum + wordWidth(w, TEXT), 0)
  const words = ends && (both(ends) > width - 16 ? ends.map((e) => SHORTER[e] ?? e) : ends)
  const [side, size] = words ? [both(words) > width - 34 ? 5 : 10, Math.min(TEXT, (TEXT * (width - 16)) / both(words))] : [10, TEXT]
  return (
    <div className={`rule by-${kind}${disabled ? ' idle' : ''}`}>
      <div className="rule-head"><span className="rule-name">{label}</span>{readout}</div>
      <div className="rule-body" ref={box}>
        <input type="range" min={min} max={max} step={exactly(step)} value={value} disabled={disabled} aria-label={label} aria-valuetext={spoken}
          onChange={thumb.onChange} onPointerMove={thumb.onPointerMove}
          onPointerDown={(e) => { thumb.onPointerDown(e); onHold?.(true) }}
          onPointerUp={() => { thumb.onPointerUp(); onHold?.(false) }}
          onPointerCancel={() => { thumb.onPointerCancel(); onHold?.(false) }} />
        {width > 0 && (
          <svg width={width} height={68} aria-hidden="true">
            <rect className="wood" x={1} y={27} width={width - 2} height={39} rx={4} />
            {marks.map((t) => <path key={t.value} className="tick" d={`M${at(t.value).toFixed(1)},28v${t.label ? 13 : 8}`} strokeWidth={t.label ? 1.6 : 1.1} />)}
            {!ends && numbered.map((t, i) => i % every === 0 && <text key={t.value} className="tick-text" x={on(t)} y={58} textAnchor="middle">{t.label}</text>)}
            {words && <><text className="tick-text" x={side} y={58} style={{ fontSize: size }}>{words[0]}</text><text className="tick-text" x={width - side} y={58} textAnchor="end" style={{ fontSize: size }}>{words[1]}</text></>}
            <path className="pointer" d={kind === 'drawing' ? `M${x - 11},4h22v17l-11,17l-11,-17Z` : `M${x - 5},4h10v34h-10Z`} />
          </svg>
        )}
      </div>
    </div>
  )
}
