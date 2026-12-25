import { useId, useMemo } from 'react'
import { type GearPair, isKit, type Machine } from '../parts/machines'
import { AirDrawing } from './AirDrawing'
import { DrillDrawing } from './DrillDrawing'
import { layoutGears, LINE } from './gears-layout'
import { KitDrawing } from './KitDrawing'
import { Arrow, line } from './shapes'

/** The sheet of the machine that the player's part works in. It is locked, and says what the machine needs. */
export function MachineDrawing({ machine, ...size }: { machine: Machine; width: number; height: number }) {
  return isKit(machine) ? <KitDrawing machine={machine} {...size} /> : machine.use === 'cordless-drill' ? <DrillDrawing machine={machine} {...size} /> : machine.use === 'wing-in-air' ? <AirDrawing machine={machine} {...size} /> : <GearsDrawing machine={machine} {...size} />
}

function GearsDrawing({ machine, width, height }: { machine: GearPair; width: number; height: number }) {
  const { text, gears, distance, names, notes } = useMemo(() => layoutGears(machine, width, height), [machine, width, height])
  const title = useId()
  const { from: [x0], to: [x1], at } = distance
  const rows = (lines: readonly string[], x: number) => lines.map((l, i) => <tspan key={i} x={x} dy={i ? text * LINE : 0}>{l}</tspan>)
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className="drawing">
      <title id={title}>{`Drawing of two gears with ${machine.teeth.join(' and ')} teeth, whose shafts have to be ${distance.text} apart`}</title>
      {gears.map((g, i) => (
        <g key={i}>
          <path d={`${line(g.outline)}Z`} className="view" strokeLinejoin="round" />
          <circle cx={g.at[0]} cy={g.at[1]} r={g.pitch} className="center" />
          <circle cx={g.at[0]} cy={g.at[1]} r={g.bearing} className="hidden" />
          <circle cx={g.at[0]} cy={g.at[1]} r={g.shaft} className="hole" />
          <path d={`M${g.at[0] - g.shaft - 7},${g.at[1]}H${g.at[0] + g.shaft + 7}M${g.at[0]},${at - 5}V${g.at[1] + g.shaft + 7}`} className="center" />
        </g>
      ))}
      <path d={line([[x0, at], [x1, at]])} className="thin" />
      <Arrow from={[x0, at]} to={[x1, at]} />
      <Arrow from={[x1, at]} to={[x0, at]} />
      <text x={(x0 + x1) / 2} y={at - 9} fontSize={text} textAnchor="middle">{distance.text}</text>
      {names.map((n) => <text key={n.x} y={n.y} fontSize={text} textAnchor="middle">{rows(n.lines, n.x)}</text>)}
      <text y={notes.y} fontSize={text}>{rows(notes.lines, notes.x)}</text>
    </svg>
  )
}
