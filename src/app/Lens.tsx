import { type PointerEvent, useRef } from 'react'
import type { Vec2 } from '../engine'
import { type Circle, crescent } from '../stage/exaggerate'

/** What the lens shows of one hole, seen from above and drawn like the stage. Everything is in mm on the stage. */
export type LensView = {
  center: Vec2
  hole: Circle
  /** The far end of the hole, when it leans. */
  far?: Circle
  /** The dowel or gauge pin in the hole. */
  pin?: Circle | undefined
  gauge?: boolean
  zone?: { radius: number; stated: number; shape: 'round' | 'one-way' } | undefined
  clear?: number | undefined
  caption: string
  bad?: boolean
}

type Props = {
  view: LensView
  index: number
  total: number
  at: Vec2
  radius: number
  /** Pixels between the middle of the lens and the right edge, so that its caption stays in sight. */
  room: number
  /** Called while the lens is moved, with its new middle. */
  onMove: (to: Vec2) => void
  onDrop: () => void
  onNext: () => void
}

const REACH = 13.5
const outline = (points: readonly Vec2[]) => `M${points.map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`).join('L')}Z`

export function Lens({ view, index, total, at, radius, room, onMove, onDrop, onNext }: Props) {
  const grab = useRef<{ from: Vec2; offset: Vec2; moved: boolean } | undefined>(undefined)
  const { center: [cx, cy], hole, far, pin, gauge, zone, clear, caption, bad } = view
  const clash = pin ? crescent(pin, hole) : []
  const size = radius * 2 + 28
  const words = `Hole ${index + 1}: ${caption}`
  // About 7.7 pixels a letter, plus the paper around them.
  const over = Math.max(0, (words.length * 7.7 + 24) / 2 + 6 - room)

  const down = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = { from: [e.clientX, e.clientY], offset: [at[0] - e.clientX, at[1] - e.clientY], moved: false }
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (!g) return
    if (!g.moved && Math.hypot(e.clientX - g.from[0], e.clientY - g.from[1]) < 5) return
    g.moved = true
    onMove([e.clientX + g.offset[0], e.clientY + g.offset[1]])
  }
  const up = () => {
    const g = grab.current
    grab.current = undefined
    if (g?.moved) onDrop()
    else if (g) onNext()
  }

  return (
    <div className={`lens${bad ? ' bad' : ''}`} style={{ left: at[0] - size / 2, top: at[1] - size / 2, width: size }}>
      <button type="button" aria-label={`Magnifying lens on hole ${index + 1} of ${total}. ${caption}. Press for the next hole, or drag it.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = undefined }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNext() } }}>
        <svg width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} aria-hidden="true">
          <g transform="rotate(38)">
            <rect x={radius + 8} y={-7} width={22} height={14} className="ferrule" />
            <rect x={radius + 28} y={-10} width={92} height={20} rx={9} className="handle" />
          </g>
          <circle r={radius + 10} className="ring" />
          <circle r={radius + 1} className="glass" />
          <clipPath id="lens-glass"><circle r={radius} /></clipPath>
          <g clipPath="url(#lens-glass)">
            <g transform={`scale(${radius / REACH}) translate(${-cx},${cy})`}>
              <circle cx={hole.at[0]} cy={-hole.at[1]} r={hole.radius} className="wall" />
              {pin && <circle cx={pin.at[0]} cy={-pin.at[1]} r={pin.radius} className={gauge ? 'dowel gauge' : 'dowel'} />}
              {zone?.shape === 'round' && <circle cx={cx} cy={-cy} r={zone.radius} className="zone" />}
              {zone?.shape === 'one-way' && <rect x={cx - zone.radius} y={-cy - 20} width={2 * zone.radius} height={40} className="zone" />}
              {zone?.shape === 'round' && zone.stated < zone.radius - 1e-6 && <circle cx={cx} cy={-cy} r={zone.stated} className="stated" />}
              {clear !== undefined && clear > 0 && <circle cx={cx} cy={-cy} r={clear} className="clear" />}
              {clash.length > 0 && <path d={outline(clash)} className="clash" />}
              {far && <circle cx={far.at[0]} cy={-far.at[1]} r={far.radius} className="far" />}
              {far && <path d={`M${hole.at[0]},${-hole.at[1]}L${far.at[0]},${-far.at[1]}`} className="lean" />}
              <path d={`M${cx - 2.2},${-cy}h4.4M${cx},${-cy - 2.2}v4.4`} className="cross" />
              <circle cx={hole.at[0]} cy={-hole.at[1]} r={0.55} className="axis" />
            </g>
          </g>
          <circle r={radius} className="rim" />
        </svg>
      </button>
      <span className="lens-caption" style={{ marginLeft: -over }}>{words}</span>
    </div>
  )
}
