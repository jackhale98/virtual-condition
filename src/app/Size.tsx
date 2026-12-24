import type { Part, SizeLimits } from '../engine'
import { formatMm } from '../drawing/format'
import type { Edit, Settle } from './attempt'
import { MmEntry } from './Entry'
import { Rule } from './Rule'

const round = (value: number) => Math.round(value * 1000) / 1000
const FINEST = 0.01

/** `thick` is for a thickness, which has no ⌀. */
type Props = { size: SizeLimits; thick: boolean; send: (edit: Edit | Settle) => void }

/** The part with its size limits the right way round. While one is being typed it can pass the other for a moment. */
export const sizesInOrder = (part: Part): Part => ({
  ...part,
  features: part.features.map((f) => {
    if ((f.kind !== 'cylinders' && f.kind !== 'slab') || f.size.min < f.size.max) return f
    return { ...f, size: { min: Math.max(FINEST, f.size.max), max: Math.max(FINEST, f.size.min) + 0.001 } }
  }),
})

/** Two faces and the size between them. */
export const ThicknessIcon = () => <svg className="thickness" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><path d="M2 2h14M2 16h14M9 4.5v9M6.2 7 9 4.2 11.8 7M6.2 11 9 13.8 11.8 11" /></svg>

/** The two limits of a size dimension, to type in. */
export function SizeEditor({ size, thick, send }: Props) {
  const set = (change: Partial<SizeLimits>, gesture: string) => { send({ type: 'size', value: { ...size, ...change }, gesture }) }
  return (
    <span className="size-editor" role="group" aria-label="Size limits">
      {!thick && <span aria-hidden="true">⌀</span>}<MmEntry label="Smallest size allowed" value={size.min} onChange={(min) => { set({ min }, 'type-min') }} />
      <span aria-hidden="true">–</span><MmEntry label="Largest size allowed" value={size.max} onChange={(max) => { set({ max }, 'type-max') }} />
    </span>
  )
}

/** A rule for each limit. They run well past where the drawing started, and a typed size can go further. */
export function SizeRules({ size, start, thick, small, send }: Props & { start: SizeLimits; small: boolean }) {
  const wide = start.max - start.min
  const reach = { min: Math.min(size.min, round(start.min - 2 * wide)), max: Math.max(size.max, round(start.max + wide)) }
  const hold = (on: boolean) => { if (on) send({ type: 'settle' }) }
  const set = (value: SizeLimits, end: string) => { send({ type: 'size', value, gesture: `slide-${end}` }) }
  const common = (value: number) => ({ kind: 'drawing' as const, value, ...reach, step: FINEST, onHold: hold, spoken: `${formatMm(value)} millimetres`, readout: <span className="reading" aria-hidden="true">{thick ? '' : '⌀'}{formatMm(value)}</span> })
  return (
    <>
      <Rule label={small ? 'Smallest' : 'Smallest allowed'} {...common(size.min)} onChange={(min) => { set({ ...size, min: Math.min(min, round(size.max - FINEST)) }, 'min') }} />
      <Rule label={small ? 'Largest' : 'Largest allowed'} {...common(size.max)} onChange={(max) => { set({ ...size, max: Math.max(max, round(size.min + FINEST)) }, 'max') }} />
    </>
  )
}
