import { useId, useMemo } from 'react'
import type { Vec2 } from '../engine'
import type { WingInAir } from '../parts/machines'
import { layoutAir } from './air-layout'
import { hatched } from './half-layout'
import { Arrow, line } from './shapes'

const closed = (points: readonly Vec2[]) => `${line(points)}Z`

/** The locked sheet of the air: which steps in the skin it follows, and which it does not. */
export function AirDrawing({ machine, width, height }: { machine: WingInAir; width: number; height: number }) {
  const at = useMemo(() => layoutAir(machine, width, height), [machine, width, height])
  const { text, notes, steps } = at
  const title = useId()
  return (
    <svg width={width} height={height} viewBox={`0 0 ${at.width} ${at.height}`} role="group" aria-labelledby={title} className="drawing">
      <title id={title}>{`What the air over the wing needs. ${steps.map((s) => `${s.name.text} may be ${s.size.text}`).join('. ')}`}</title>
      <path d={closed(at.wing)} className="view" strokeLinejoin="round" />
      <path d={closed(at.panel)} className="piece-mine" />
      {at.gaps.map((g, i) => <path key={i} d={line(g)} className="view-line" />)}
      {at.streams.map((s, i) => <g key={i}><path d={line(s)} className="thin" /><Arrow from={s.at(-2) as Vec2} to={s.at(-1) as Vec2} /></g>)}
      {at.called.map((c) => (
        <g key={c.text} className={c.leader ? 'yours' : undefined}>
          {c.leader && <><path d={line(c.leader)} className="thin" /><circle cx={c.leader[1][0]} cy={c.leader[1][1]} r={2.4} fill="currentColor" /></>}
          <text x={c.at[0]} y={c.at[1]} fontSize={text} textAnchor={c.anchor}>{c.text}</text>
        </g>
      ))}
      {steps.map(({ name, skin, air, size, extensions }) => {
        const [low, high] = [Math.max(size.from, size.to), Math.min(size.from, size.to)]
        return (
          <g key={name.text}>
            <text x={name.at[0]} y={name.at[1]} fontSize={text}>{name.text}</text>
            <path d={closed(skin)} className="cut" />
            <path d={hatched(skin, 9).map(line).join('')} className="hatch" />
            <path d={line(skin.slice(0, 4))} className="piece-edge" />
            {air.map((a, i) => <g key={i}><path d={line(a)} className="thin" /><Arrow from={a.at(-2) as Vec2} to={a.at(-1) as Vec2} /></g>)}
            <path d={extensions.map(line).join('')} className="thin" />
            <path d={line([[size.at, high - 20], [size.at, high]]) + line([[size.at, low], [size.at, low + 20]])} className="thin" />
            <Arrow from={[size.at, high - 20]} to={[size.at, high]} />
            <Arrow from={[size.at, low + 20]} to={[size.at, low]} />
            <text x={size.x} y={(low + high) / 2 + text * 0.35} fontSize={text}>{size.text}</text>
          </g>
        )
      })}
      <text y={notes.y} fontSize={text}>{notes.lines.map((l, i) => <tspan key={i} x={notes.x} dy={i ? text * 1.38 : 0}>{l}</tspan>)}</text>
    </svg>
  )
}
