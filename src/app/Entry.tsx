import { useId, useState } from 'react'
import { formatMm, type Read, readCount, readMm } from '../drawing/format'

type Props<T> = { label: string; value: T; show: (value: T) => string; read: (text: string) => Read<T>; onChange: (value: T) => void; className?: string; empty?: string; numeric?: boolean }

/** A box to type in. Every valid keystroke counts at once, and anything else is explained and then dropped. */
function Entry<T>({ label, value, show, read, onChange, className = '', empty, numeric = true }: Props<T>) {
  const [text, setText] = useState<string>()
  const [problem, setProblem] = useState<string>()
  const id = useId()
  const leave = () => {
    setText(undefined)
    setProblem(undefined)
  }
  return (
    <span className={`entry ${className}`}>
      <input type="text" inputMode={numeric ? 'decimal' : 'text'} autoComplete="off" spellCheck={false} aria-label={label} placeholder={empty}
        aria-invalid={problem !== undefined} aria-describedby={problem ? id : undefined} value={text ?? show(value)}
        onFocus={(e) => { e.target.select() }} onBlur={leave}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
        onChange={(e) => {
          const typed = e.target.value
          const result = read(typed)
          setText(typed)
          setProblem('problem' in result ? result.problem : undefined)
          if ('value' in result) onChange(result.value)
        }} />
      {problem && <span id={id} role="alert" className="entry-problem">{problem}</span>}
    </span>
  )
}

type Common = { label: string; className?: string }

export const MmEntry = ({ value, onChange, most, ...rest }: Common & { value: number; onChange: (value: number) => void; /** The largest value that makes sense here. */ most?: number }) =>
  <Entry value={value} show={formatMm} read={(text) => readMm(text, most)} onChange={onChange} {...rest} />

export const CountEntry = ({ value, onChange, ...rest }: Common & { value: number | undefined; onChange: (value: number | undefined) => void }) =>
  <Entry value={value} show={(n) => (n === undefined ? '' : `${n}X`)} read={readCount} onChange={onChange} empty="–" {...rest} />
