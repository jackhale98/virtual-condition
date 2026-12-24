import { useId, useMemo } from 'react'
import type { Vec2 } from '../engine'
import type { Drill } from '../parts/machines'
import { layoutDrill } from './drill-layout'
import { formatLimits } from './format'
import { line, SectionEnds } from './shapes'

const closed = (points: readonly Vec2[]) => `${line(points)}Z`

/** The locked sheet of the drill: what lies between the two halves, and how much room it may have. */
export function DrillDrawing({ machine, width, height }: { machine: Drill; width: number; height: number }) {
  const at = useMemo(() => layoutDrill(machine, width, height), [machine, width, height])
  const { text, motor, section, notes } = at
  const title = useId()
  const rows = (lines: readonly string[], x: number) => lines.map((l, i) => <tspan key={i} x={x} dy={i ? text * 1.38 : 0}>{l}</tspan>)
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className="drawing">
      <title id={title}>{`Drawing of a cordless drill, with a ⌀${formatLimits(machine.motor)} motor between the two halves of its housing`}</title>
      {at.others.map((o, i) => <path key={i} d={closed(o)} className="view" />)}
      <path d={closed(at.housing)} className="view" />
      {at.behind.map((b, i) => <rect key={i} {...b} className="view" />)}
      {at.halves.map((h, i) => <path key={i} d={closed(h)} className="view" />)}
      {at.hatch.map((h, i) => <path key={i} d={h.map(line).join('')} className="hatch" />)}
      <circle cx={motor.at[0]} cy={motor.at[1]} r={motor.radius} className="hole" />
      <path d={closed(at.halves[0])} className="piece-mine" />
      <SectionEnds ends={section} />
      <path d={at.centers.map(line).join('')} className="center" />
      {at.names.map(({ lines, x, y, anchor, leader, mine }) => (
        <g key={lines[0]} className={mine ? 'yours' : undefined}>
          <path d={line(leader)} className="thin" />
          <circle cx={leader[1][0]} cy={leader[1][1]} r={2.4} fill="currentColor" />
          <text y={y} fontSize={text} textAnchor={anchor}>{rows(lines, x)}</text>
        </g>
      ))}
      <text y={notes.y} fontSize={text}>{rows(notes.lines, notes.x)}</text>
    </svg>
  )
}
