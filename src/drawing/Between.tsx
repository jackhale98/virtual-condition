import type { Vec2 } from '../engine'
import { Arrow } from './shapes'

/** Written under a frame that applies from one letter on an edge to another. */
export function Between({ from, to, at, size }: { from: string; to: string; at: Vec2; size: number }) {
  const y = -size * 0.35
  return (
    <g transform={`translate(${at[0]},${at[1]})`} fontSize={size}>
      <text>{from}</text>
      <path d={`M17,${y}h18`} className="thin" />
      <Arrow from={[30, y]} to={[16, y]} />
      <Arrow from={[20, y]} to={[36, y]} />
      <text x={41}>{to}</text>
    </g>
  )
}
