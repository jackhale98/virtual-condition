import type { KeyboardEvent, ReactNode } from 'react'
import type { Vec2 } from '../engine'
import { bitWidth, type Cell, frameWords } from './cells'
import { type Box, DATUM_SIZE, type PlacedDatum, type PlacedFrame, type PlacedSize } from './layout'
import type { GeneralNote } from './note'
import { ModifierShape, SymbolShape } from './symbols'

export const line = (points: readonly Vec2[]) => `M${points.map((p) => p.map((n) => n.toFixed(1)).join(',')).join('L')}`

export function Arrow({ from, to }: { from: Vec2; to: Vec2 }) {
  const a = (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI
  return <path d="M0,0L-11,2.9L-11,-2.9Z" transform={`translate(${to[0]},${to[1]}) rotate(${a})`} fill="currentColor" />
}

export function Leader({ points }: { points: readonly Vec2[] }) {
  const [from, to] = points.slice(-2) as [Vec2, Vec2]
  return <><path d={line(points)} className="thin" /><Arrow from={from} to={to} /></>
}

function CellShape({ cell, x, height, size }: { cell: Cell; x: number; height: number; size: number }) {
  const middle = height / 2
  const starts = cell.bits.map((_, i) => cell.bits.slice(0, i).reduce((sum, b) => sum + bitWidth(b, size), 7.5))
  return (
    <g transform={`translate(${x},0)`}>
      {cell.symbol && <g transform={`translate(${cell.width / 2},${middle}) scale(${size / 18})`}><SymbolShape of={cell.symbol} /></g>}
      {cell.bits.map((bit, i) => ('text' in bit
        ? <text key={i} x={starts[i]} y={middle + size * 0.35} fontSize={size} xmlSpace="preserve">{bit.text}</text>
        : <g key={i} transform={`translate(${(starts[i] ?? 0) + size * 0.88},${middle})`}><ModifierShape letter={bit.circled} radius={size * 0.6} /></g>))}
      <path d={`M${cell.width},0V${height}`} className="thin" />
    </g>
  )
}

export function FrameShapes({ placed }: { placed: PlacedFrame }) {
  const { shape, x, y } = placed
  const starts = shape.cells.map((_, i) => shape.cells.slice(0, i).reduce((sum, c) => sum + c.width, 0))
  return (
    <g transform={`translate(${x},${y})`}>
      <rect width={shape.width} height={shape.height} className="frame" />
      {shape.cells.map((cell, i) => <CellShape key={i} cell={cell} x={starts[i] ?? 0} height={shape.height} size={shape.size} />)}
    </g>
  )
}

export function DatumSymbol({ letter, at, toward, size }: PlacedDatum & { size: number }) {
  const turn = { down: 0, left: 90, right: -90, up: 180 }[toward]
  const box = DATUM_SIZE - 13
  const center: Vec2 = toward === 'down' || toward === 'up' ? [at[0], at[1] + (toward === 'up' ? -box : box)] : [at[0] + (toward === 'right' ? box : -box), at[1]]
  return (
    <g>
      <g transform={`translate(${at[0]},${at[1]}) rotate(${turn})`}>
        <path d="M-7,0H7L0,11Z" fill="currentColor" />
        <path d={`M0,11V${box - 13}`} className="thin" />
      </g>
      <rect x={center[0] - 13} y={center[1] - 13} width={26} height={26} className="frame" />
      <text x={center[0]} y={center[1] + size * 0.35} fontSize={size} textAnchor="middle">{letter}</text>
    </g>
  )
}

/**
 * A basic dimension between two points, in a box, with extension lines back to the view. With `aside`, the box is
 * past its outer end, and the arrow there points in. The other end is shared with a dimension whose arrow points at it,
 * or is `alone` and has an arrow of its own from outside.
 */
export function BasicDimension({ from, to, at, text, size, upright = from[0] === to[0], aside }: { from: Vec2; to: Vec2; at: number; text: string; size: number; upright?: boolean; aside?: { words: Vec2; outer: 'from' | 'to'; alone?: boolean } | undefined }) {
  const [a, b]: [Vec2, Vec2] = upright ? [[at, from[1]], [at, to[1]]] : [[from[0], at], [to[0], at]]
  const middle: Vec2 = aside?.words ?? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const past = (p: Vec2, end: Vec2): Vec2 => (upright ? [end[0] + 7 * Math.sign(end[0] - p[0]), p[1]] : [p[0], end[1] + 7])
  const w = text.length * size * 0.66 + 12
  const [inner, outer] = aside?.outer === 'from' ? [b, a] : [a, b]
  const tail: Vec2 = [inner[0] + 20 * Math.sign(inner[0] - outer[0]), inner[1] + 20 * Math.sign(inner[1] - outer[1])]
  return (
    <g>
      <path d={`${line([from, past(from, a)])}${line([to, past(to, b)])}${line(aside ? [aside.outer === 'from' ? b : a, middle] : [a, b])}`} className="thin" />
      {aside?.alone && <><path d={line([inner, tail])} className="thin" /><Arrow from={tail} to={inner} /></>}
      {aside ? <Arrow from={middle} to={aside.outer === 'from' ? a : b} /> : <><Arrow from={b} to={a} /><Arrow from={a} to={b} /></>}
      <rect x={middle[0] - w / 2} y={middle[1] - 13} width={w} height={26} className="basic" />
      <text x={middle[0]} y={middle[1] + size * 0.35} fontSize={size} textAnchor="middle">{text}</text>
    </g>
  )
}

/**
 * A plain size with limits, above a view that starts at `top`, or below one that ends there. Where there is no
 * room between its lines, the arrows point in from outside.
 */
export function SizeAcross({ from, to, at, text, x, top, size }: PlacedSize & { top: number | readonly [number, number]; size: number }) {
  const inside = to - from > 30
  const reach = inside ? 0 : 17
  const [a, b] = typeof top === 'number' ? [top, top] : top
  const out = at > a ? 1 : -1
  return (
    <g>
      <path d={`M${from},${a + 3 * out}V${at + 5 * out}M${to},${b + 3 * out}V${at + 5 * out}M${from - reach},${at}H${inside ? to : from}M${to},${at}h${reach}`} className="thin" />
      <Arrow from={[inside ? to : from - 20, at]} to={[from, at]} />
      <Arrow from={[inside ? from : to + 20, at]} to={[to, at]} />
      <text x={x} y={out > 0 ? at + size + 3 : at - 9} fontSize={size} textAnchor="middle">{text}</text>
    </g>
  )
}

/** Something on the drawing that can be picked with a pointer, a finger or the keyboard. */
export function Pick({ label, on, pressed, children }: { label: string; on: () => void; pressed?: boolean; children: ReactNode }) {
  const press = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    on()
  }
  return <g role="button" tabIndex={0} aria-label={label} aria-pressed={pressed} className="pick" onClick={on} onKeyDown={press}>{children}</g>
}

export const grow = ({ x, y, width, height }: Box, by: number) => ({ x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by })

/** At least 44 pixels each way, so that a finger can hit it. */
export function reach(box: Box): Box {
  const [w, h] = [Math.max(44, box.width + 12), Math.max(44, box.height + 8)]
  return { x: box.x + box.width / 2 - w / 2, y: box.y + box.height / 2 - h / 2, width: w, height: h }
}

type FrameProps = {
  placed: PlacedFrame
  /** Without this, the frame is only a picture. */
  onPick?: ((control: string) => void) | undefined
  /** `edit` for the player's own frames, `look` for locked ones. */
  to: 'edit' | 'look'
  selected: string | undefined
  /** Whether another frame touches this one. */
  stacked?: boolean
}

/** A frame on the drawing that can be picked. */
export function FramePick({ placed, onPick, to, selected, stacked = false }: FrameProps) {
  const { control, shape, x, y } = placed
  const box = { x, y, width: shape.width, height: shape.height }
  if (!onPick) return <FrameShapes placed={placed} />
  const on = selected === control.id
  return (
    <Pick label={to === 'edit' ? `Edit ${frameWords(control)}` : `See ${frameWords(control)} on the part`} pressed={on} on={() => { onPick(control.id) }}>
      <rect {...reach(box)} className="reach" />
      {on && <rect {...grow(box, stacked ? 2.5 : 5)} className="chosen" />}
      <FrameShapes placed={placed} />
    </Pick>
  )
}

/** The general note, with its frame between the words. */
export function NoteShapes({ note, onPick, selected }: { note: GeneralNote; onPick?: ((control: string) => void) | undefined; selected?: string | undefined }) {
  const { size, row, lines, frame } = note
  return (
    <g>
      {lines.map(({ x, y, rows }) => <text key={y} y={y} fontSize={size}>{rows.map((words, i) => <tspan key={words} x={x} dy={i ? row : 0}>{words}</tspan>)}</text>)}
      {frame && <FramePick placed={frame} to="look" onPick={onPick} selected={selected} />}
    </g>
  )
}

/** The two ends of the line where a view is cut across. The rest of it would only be in the way. */
export function SectionEnds({ ends }: { ends: readonly { end: readonly [Vec2, Vec2]; arrow: readonly [Vec2, Vec2] }[] }) {
  return ends.map(({ end, arrow: [from, to] }, i) => (
    <g key={i} pointerEvents="none"><path d={line(end)} className="cutting" /><path d={line([from, to])} className="view-line" /><Arrow from={from} to={to} /></g>
  ))
}
