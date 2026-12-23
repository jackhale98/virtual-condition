import { type KeyboardEvent, type ReactNode, useId, useMemo } from 'react'
import type { Part, Vec2 } from '../engine'
import { type Cell, frameWords } from './cells'
import { type Box, DATUM_SIZE, layoutPlate, type PlacedFrame, type PlateLayout } from './layout'
import { ModifierShape, RedRing, SymbolShape } from './symbols'

export type AttachPoint = 'size' | 'surface'

type Props = {
  part: Part
  width: number
  height: number
  /** The feature the player controls. Its callouts are blue and can be picked. */
  own?: string
  /** Set while the player is placing a control, so the places it can go stand out. */
  placing?: boolean
  /** The id of the control being edited. */
  selected?: string | undefined
  onAttach?: (to: AttachPoint) => void
  onSelect?: (control: string) => void
  /** Called when a locked frame is picked, to see on the part what it allows. */
  onLook?: (control: string) => void
  /** Names from the layout's boxes to ring in red pencil. */
  rings?: readonly string[]
}

const line = (points: readonly Vec2[]) => `M${points.map((p) => p.map((n) => n.toFixed(1)).join(',')).join('L')}`

function Arrow({ from, to }: { from: Vec2; to: Vec2 }) {
  const a = (Math.atan2(to[1] - from[1], to[0] - from[0]) * 180) / Math.PI
  return <path d="M0,0L-11,2.9L-11,-2.9Z" transform={`translate(${to[0]},${to[1]}) rotate(${a})`} fill="currentColor" />
}

function Leader({ points }: { points: readonly Vec2[] }) {
  const [from, to] = points.slice(-2) as [Vec2, Vec2]
  return <><path d={line(points)} className="thin" /><Arrow from={from} to={to} /></>
}

function CellShape({ cell, x, height, size }: { cell: Cell; x: number; height: number; size: number }) {
  const middle = height / 2
  return (
    <g transform={`translate(${x},0)`}>
      {cell.symbol && <g transform={`translate(${cell.width / 2},${middle}) scale(${size / 18})`}><SymbolShape of={cell.symbol} /></g>}
      {cell.text && <text x={7.5} y={middle + size * 0.35} fontSize={size}>{cell.text}</text>}
      {cell.modifier && <g transform={`translate(${cell.width - 7.5 - size * 0.62},${middle})`}><ModifierShape letter={cell.modifier} radius={size * 0.6} /></g>}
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

function DatumSymbol({ letter, at, toward, size }: PlateLayout['datums'][number] & { size: number }) {
  const turn = { down: 0, left: 90, right: -90 }[toward]
  const box = DATUM_SIZE - 13
  const center: Vec2 = toward === 'down' ? [at[0], at[1] + box] : [at[0] + (toward === 'right' ? box : -box), at[1]]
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

/** A basic dimension between two points, in a box, with extension lines back to the view. */
function BasicDimension({ from, to, at, text, size }: { from: Vec2; to: Vec2; at: number; text: string; size: number }) {
  const upright = from[0] === to[0]
  const [a, b]: [Vec2, Vec2] = upright ? [[at, from[1]], [at, to[1]]] : [[from[0], at], [to[0], at]]
  const middle: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const past = (p: Vec2, end: Vec2): Vec2 => (upright ? [end[0] - 7, p[1]] : [p[0], end[1] + 7])
  const w = text.length * size * 0.66 + 12
  return (
    <g>
      <path d={`${line([from, past(from, a)])}${line([to, past(to, b)])}${line([a, b])}`} className="thin" />
      <Arrow from={b} to={a} />
      <Arrow from={a} to={b} />
      <rect x={middle[0] - w / 2} y={middle[1] - 13} width={w} height={26} className="basic" />
      <text x={middle[0]} y={middle[1] + size * 0.35} fontSize={size} textAnchor="middle">{text}</text>
    </g>
  )
}

/** Something on the drawing that can be picked with a pointer, a finger or the keyboard. */
function Pick({ label, on, pressed, children }: { label: string; on: () => void; pressed?: boolean; children: ReactNode }) {
  const press = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    on()
  }
  return <g role="button" tabIndex={0} aria-label={label} aria-pressed={pressed} className="pick" onClick={on} onKeyDown={press}>{children}</g>
}

const grow = ({ x, y, width, height }: Box, by: number) => ({ x: x - by, y: y - by, width: width + 2 * by, height: height + 2 * by })

/** At least 44 pixels each way, so that a finger can hit it. */
function reach(box: Box): Box {
  const [w, h] = [Math.max(44, box.width + 12), Math.max(44, box.height + 8)]
  return { x: box.x + box.width / 2 - w / 2, y: box.y + box.height / 2 - h / 2, width: w, height: h }
}

export function PlateDrawing(props: Props) {
  const { part, width, height, own, placing = false, selected, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutPlate(part, width, height), [part, width, height])
  const { front, side, holes, radius, callout, scale, text, pattern, boxes } = at
  const title = useId()
  const profileY = at.profile ? at.profile.y + at.profile.shape.height / 2 : 0
  const pins = pattern.material === 'external'
  const yours = own === pattern.id
  const [first, , , last] = holes as [Vec2, Vec2, Vec2, Vec2]
  const xs = [...new Set(holes.map(([x]) => x))].sort((a, b) => a - b)
  const ys = [...new Set(holes.map(([, y]) => y))].sort((a, b) => a - b)
  const faceX = at.faceRight ? side.x + side.width : boxes[`datum ${at.datums.find((d) => d.toward !== 'down')?.letter ?? ''}`]?.x ?? side.x
  const plateX = pins ? side.x + 26 * scale : side.x
  const edgeOf = ([x, y]: Vec2, toward: Vec2): Vec2 => {
    const d = Math.hypot(toward[0] - x, toward[1] - y) || 1
    return [x + ((toward[0] - x) / d) * radius, y + ((toward[1] - y) / d) * radius]
  }
  const bend: Vec2 = [Math.min(callout.x - 18, first[0] - 2), callout.y - text * 0.35]
  const holeWord = pins ? 'pin' : 'hole'

  const frames = (list: readonly PlacedFrame[]) => list.map((placed) => {
    const { control, shape, x, y } = placed
    const box = { x, y, width: shape.width, height: shape.height }
    if (!yours || !onSelect) return <FrameShapes key={control.id} placed={placed} />
    const on = selected === control.id
    return (
      <Pick key={control.id} label={`Edit ${frameWords(control)}`} pressed={on} on={() => { onSelect(control.id) }}>
        <rect {...reach(box)} className="reach" />
        {on && <rect {...grow(box, list.length > 1 ? 2.5 : 5)} className="chosen" />}
        <FrameShapes placed={placed} />
      </Pick>
    )
  })

  const locked = (placed: PlacedFrame) => {
    const { control, shape, x, y } = placed
    const box = { x, y, width: shape.width, height: shape.height }
    if (!onLook) return <FrameShapes placed={placed} />
    const on = selected === control.id
    return (
      <Pick label={`See ${frameWords(control)} on the part`} pressed={on} on={() => { onLook(control.id) }}>
        <rect {...reach(box)} className="reach" />
        {on && <rect {...grow(box, 5)} className="chosen" />}
        <FrameShapes placed={placed} />
      </Pick>
    )
  }

  const sizeText = (
    <text x={callout.x} y={callout.y} fontSize={text + 1}>
      {callout.count && <tspan className={yours ? 'blue' : ''}>{callout.count} </tspan>}{callout.limits}
    </text>
  )
  const target = yours && onAttach

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}: ${holes.length} ${holeWord}s, ${callout.count || 'no count'}, diameter ${callout.limits.slice(1)}`}</title>
      <rect {...front} className="view" />
      {pins && <path d={ys.map((y) => `M${plateX},${y - radius}H${side.x}V${y + radius}H${plateX}`).join('')} className="view" />}
      <rect x={plateX} y={side.y} width={14 * scale} height={side.height} className="view" />
      {!pins && <path d={ys.map((y) => `M${side.x},${y - radius}h${side.width}M${side.x},${y + radius}h${side.width}`).join('')} className="hidden" />}
      <path d={ys.map((y) => `M${side.x - 9},${y}H${side.x + side.width + 9}`).join('')} className="center" />
      {holes.map(([x, y], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={radius} className={pins ? 'view' : 'hole'} />
          <path d={`M${x - radius - 10},${y}H${x + radius + 10}M${x},${y - radius - 10}V${y + radius + 10}`} className="center" />
        </g>
      ))}

      <BasicDimension from={[xs[0] ?? 0, front.y + front.height - 10]} to={[xs.at(-1) ?? 0, front.y + front.height - 10]} at={front.y + front.height + 34} text={String((pattern.centers[0]?.[0] ?? 0) * 2)} size={text} />
      <BasicDimension from={[front.x + 10, ys[0] ?? 0]} to={[front.x + 10, ys.at(-1) ?? 0]} at={26} text={String((pattern.centers[0]?.[1] ?? 0) * 2)} size={text} />

      {at.profile && (
        <g>
          {locked(at.profile)}
          <Leader points={[[at.profile.x + at.profile.shape.width, profileY], [at.profile.lead, profileY], [at.profile.lead, front.y]]} />
          <circle cx={at.profile.lead} cy={profileY} r={5.5} className="around" />
        </g>
      )}
      {at.flatness && (
        <g>
          {locked(at.flatness)}
          <Leader points={pins
            ? [[at.flatness.x + 20, at.flatness.y], [at.flatness.x + 20, front.y + front.height + 8], [plateX, front.y + front.height - 12]]
            : [[at.flatness.x + at.flatness.shape.width - 10, at.flatness.y], [at.flatness.x + at.flatness.shape.width - 10, front.y + front.height + 8], [faceX, front.y + front.height - 12]]} />
        </g>
      )}

      <g className={yours ? 'yours' : undefined}>
        {target ? (
          <Pick label={`Size dimension, ${callout.count} ${callout.limits}`} on={() => { onAttach('size') }}>
            <rect {...reach(boxes.callout as Box)} className="reach target" />
            <g className="ink">{sizeText}</g>
          </Pick>
        ) : <g className="ink">{sizeText}</g>}
        <g className="ink"><Leader points={[[callout.x - 5, bend[1]], bend, edgeOf(first, bend)]} /></g>
        {target && (
          <Pick label={`Surface of a ${holeWord}`} on={() => { onAttach('surface') }}>
            <circle cx={last[0]} cy={last[1]} r={Math.max(22, radius + 8)} className="reach target round" />
          </Pick>
        )}
        {frames(at.onSize)}
        {at.onSurface[0] && (
          <Leader points={[[at.onSurface[0].x + at.onSurface[0].shape.width / 2, at.onSurface[0].y + at.onSurface.length * at.onSurface[0].shape.height], edgeOf(last, [at.onSurface[0].x, at.onSurface[0].y])]} />
        )}
        {frames(at.onSurface)}
      </g>
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}
      {rings.flatMap((name) => { const box = boxes[name]; return box ? [<RedRing key={name} {...box} />] : [] })}
    </svg>
  )
}
