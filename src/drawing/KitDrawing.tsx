import { useId, useMemo } from 'react'
import type { Kit } from '../parts/machines'
import { type KitView, layoutKit, LINE } from './kit-layout'
import { line } from './shapes'

/** The sheet of a machine that is made from pieces. The player's part is dashed, because its own sheet says how it is made. */
export function KitDrawing({ machine, width, height }: { machine: Kit; width: number; height: number }) {
  const { text, front, above, names, notes, breaks } = useMemo(() => layoutKit(machine, width, height), [machine, width, height])
  const id = useId()
  const closed = (points: Parameters<typeof line>[0]) => `${line(points)}Z`
  const view = (name: 'front' | 'above', { window, groups, mine, ends }: KitView) => (
    <g>
      <clipPath id={`${id}-${name}`}><rect {...window} /></clipPath>
      <g clipPath={`url(#${id}-${name})`} strokeLinejoin="round">
        {groups.map(({ name: group, shapes, open }, i) => (
          // The lines first and the fill over them, so that pieces of one thing have no line between them.
          <g key={i}>
            {shapes.map((s, n) => <path key={n} d={closed(s)} className="piece-edge" />)}
            {shapes.map((s, n) => <path key={n} d={closed(s)} className="piece" />)}
            {name === 'front' && shapes.map((s, n) => <path key={n} d={closed(s)} fill={`url(#${id}-${[...group].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 2 ? 'left' : 'right'})`} />)}
            {open.map((s, n) => <path key={n} d={closed(s)} className="piece-edge" />)}
            {open.map((s, n) => <path key={n} d={closed(s)} className="cut-open" />)}
          </g>
        ))}
        {mine.map((s, i) => <path key={i} d={closed(s)} className="piece-mine" />)}
      </g>
      {ends.map((e, i) => <path key={i} d={line(e)} className="thin" />)}
    </g>
  )
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={id} className="drawing">
      <title id={id}>{`Drawing of ${machine.sheet.about}`}</title>
      {(['left', 'right'] as const).map((way) => (
        <pattern key={way} id={`${id}-${way}`} width={7} height={7} patternUnits="userSpaceOnUse" patternTransform={`rotate(${way === 'left' ? -45 : 45})`}><path d="M0,0V7" className="hatch" /></pattern>
      ))}
      {above && view('above', above)}
      {view('front', front)}
      {breaks.map((b, i) => <g key={i}><path d={line(b)} className="break-gap" /><path d={line(b.map(([x, y]) => [x, y - 3.5]))} className="thin" /><path d={line(b.map(([x, y]) => [x, y + 3.5]))} className="thin" /></g>)}
      {names.map(({ lines, x, y, anchor, leader, mine }, i) => (
        <g key={i} className={mine ? 'yours' : undefined}>
          <path d={line(leader)} className="thin" />
          <circle cx={leader[1][0]} cy={leader[1][1]} r={2.6} fill="currentColor" />
          <text y={y} fontSize={text} textAnchor={anchor}>{lines.map((l, n) => <tspan key={n} x={x} dy={n ? text * LINE : 0}>{l}</tspan>)}</text>
        </g>
      ))}
      <text y={notes.y} fontSize={text}>{notes.lines.map((l, i) => <tspan key={i} x={notes.x} dy={i ? text * LINE : 0}>{l}</tspan>)}</text>
    </svg>
  )
}
