import { type PointerEvent, type Ref, useId, useRef } from 'react'
import type { Vec2 } from '../engine'
import { type Circle, crescent } from '../stage/exaggerate'
import { RIGHT } from '../stage/view'
import { scrollsPast, sideways } from './thumb'

/**
 * What the lens shows, drawn like the stage. Everything is in mm on the stage. It is seen from straight above and
 * turns with the bench, so that whatever moves to the right there does so here. Only a ring and a round opening are seen
 * along their axis, and an edge or a hole with `front` from the front. A close-up is the bench itself, drawn larger.
 */
export type LensView = { center: Vec2; caption: string; bad?: boolean; /** How far around its center the lens sees, in mm on the stage. */ reach?: number } & (HoleView | EdgeView | RingView | PlugView | MarkView | PairView | RoundView | { kind: 'close' })

type HoleView = {
  kind: 'hole'
  /** For a hole that does not stand upright: looking straight into it, with up at the top. */
  front?: true
  hole: Circle
  /** The far end of the hole, when it leans. */
  far?: Circle
  /** The dowel or gauge pin in the hole. */
  pin?: Circle | undefined
  gauge?: boolean
  /** The hole in the plate below, when bolts go through both. */
  under?: Circle
  /** `at` is only given where the zone itself is loose, and so is not around the true position. */
  zone?: { at?: Vec2; radius: number; stated: number; shape: 'round' | 'one-way' } | undefined
  clear?: number | undefined
  /** The outside of the part, where only a wall of metal is left around the hole. */
  outside?: Circle | undefined
  /** The circle that the hole must stay inside, so that enough metal is left. */
  keep?: Circle | undefined
}

type EdgeView = {
  kind: 'edge'
  front?: true
  cover: readonly Vec2[]
  /** The part underneath, once the cover rests on it. */
  housing?: readonly Vec2[]
  /** The true profile, from end to end. */
  profile: readonly Vec2[]
  zone?: readonly Vec2[] | undefined
  /** Where the step is past its limit. */
  beyond?: readonly Vec2[]
}

/** One ring of a part that turns, seen along its axis. */
type RingView = {
  kind: 'ring'
  body: Circle
  /** The two circles it must stay between. */
  zone?: { inner: number; outer: number; center: Vec2 } | undefined
  /** Whether to show where it does not reach the inner one. */
  short?: boolean
}

/** One half of a housing cut across, or two that close around something round, seen along its axis. All of it is as drawn. */
type PairView = {
  kind: 'pair'
  own: readonly Vec2[]
  mate?: readonly Vec2[]
  round?: Circle
  zones?: readonly (readonly Vec2[])[]
  /** The true profile of each groove. */
  profiles?: readonly (readonly Vec2[])[]
  /** Where the two touch what lies between them while they are still apart, or the room around it when that is too much. */
  touches?: readonly Vec2[]
  room?: readonly Vec2[]
}

/** A round opening in the metal of a housing, seen along its axis, with where that axis has to be, or with a wheel that turns in it. */
type RoundView = {
  kind: 'round'
  opening: Circle
  /** Where the axis of another surface has to be, and where it is. */
  zone?: Circle | undefined
  axis?: Vec2
  wheel?: Circle
  /** The two circles that the edge of the wheel has to stay between, around the middle of the opening. */
  between?: Vec2 | undefined
}

/** A mark that a beam has to hit: a ring around the middle of the glass, and where the beam lands. */
type MarkView = { kind: 'mark'; ring: number; spot?: { at: Vec2 } }

/** A pin, a rod or a boss at one height, seen from above. All radii are as drawn. */
type PlugView = {
  kind: 'plug'
  body: Circle
  /** The other end or the middle of it, where it bends or leans. */
  far?: Circle
  /** The hole it has gone into. */
  opening?: Circle
  /** Where the axis must stay, around the middle of the glass. */
  zone?: number
  /** The room that it needs, or that no legal one leaves. */
  envelope?: number
  /** Whether that is more room than there is. */
  short?: boolean
}

type Props = {
  view: LensView
  /** `where` finishes "Magnifying lens on". `next` says what a press goes on to. */
  place: { name: string; where: string; next: string }
  at: Vec2
  radius: number
  /** Pixels between the middle of the lens and the right edge, so that its caption stays in sight. */
  room: number
  /** Called while the lens is moved, with its new middle. */
  onMove: (to: Vec2) => void
  onDrop: () => void
  /** Whether it is where it waits, and not where the player put it. */
  rests?: boolean
  onNext: () => void
  /** The part of the glass that turns with the bench. */
  turning?: Ref<SVGGElement>
  /** Where the stage draws a close-up. */
  close?: Ref<HTMLCanvasElement>
}

/** Puts what is seen from above the way round that the bench is seen. `right` is the way that runs to the right on the screen. */
export const turnedTo = ([x, y]: Vec2): string => `rotate(${((Math.atan2(y, x) * 180) / Math.PI).toFixed(2)})`
const AT_HOME = turnedTo(RIGHT)
const fromAbove = (view: LensView): boolean => view.kind === 'plug' || view.kind === 'mark' || ((view.kind === 'edge' || view.kind === 'hole') && !view.front)

const REACH = 13.5
const path = (points: readonly Vec2[]) => `M${points.map(([x, y]) => `${x.toFixed(3)},${(-y).toFixed(3)}`).join('L')}`
const outline = (points: readonly Vec2[]) => `${path(points)}Z`

function HoleGlass({ center: [cx, cy], hole, far, pin, gauge, under, zone, clear, outside, keep }: LensView & HoleView) {
  const clash = pin ? crescent(pin, hole) : keep ? crescent(hole, keep) : []
  const [zx, zy] = zone?.at ?? [cx, cy]
  return (
    <>
      {outside && <rect x={cx - 40} y={-cy - 40} width={80} height={80} className="bare" />}
      {outside && <circle cx={outside.at[0]} cy={-outside.at[1]} r={outside.radius} className="metal" />}
      {keep && outside && <path d={round(outside.at, outside.radius) + round(keep.at, keep.radius)} fillRule="evenodd" className="zone" />}
      <circle cx={hole.at[0]} cy={-hole.at[1]} r={hole.radius} className="wall" />
      {under && <circle cx={under.at[0]} cy={-under.at[1]} r={under.radius} className="far" />}
      {pin && <circle cx={pin.at[0]} cy={-pin.at[1]} r={pin.radius} className={gauge ? 'dowel gauge' : 'dowel'} />}
      {zone?.shape === 'round' && <circle cx={zx} cy={-zy} r={zone.radius} className="zone" />}
      {zone?.shape === 'one-way' && <rect x={zx - zone.radius} y={-zy - 20} width={2 * zone.radius} height={40} className="zone" />}
      {zone?.shape === 'round' && zone.stated < zone.radius - 1e-6 && <circle cx={zx} cy={-zy} r={zone.stated} className="stated" />}
      {clear !== undefined && clear > 0 && <circle cx={cx} cy={-cy} r={clear} className="clear" />}
      {clash.length > 0 && <path d={outline(clash)} className="clash" />}
      {far && <circle cx={far.at[0]} cy={-far.at[1]} r={far.radius} className="far" />}
      {far && <path d={`M${hole.at[0]},${-hole.at[1]}L${far.at[0]},${-far.at[1]}`} className="lean" />}
      <path d={`M${cx - 2.2},${-cy}h4.4M${cx},${-cy - 2.2}v4.4`} className="cross" />
      <circle cx={hole.at[0]} cy={-hole.at[1]} r={0.55} className="axis" />
    </>
  )
}

/** The bench shows as paper, so that both parts stand out against it. */
function EdgeGlass({ center: [cx, cy], cover, housing, profile, zone, beyond, front }: LensView & EdgeView) {
  return (
    <>
      <rect x={cx - 40} y={-cy - 40} width={80} height={80} className="bare" />
      {housing && <path d={outline(housing)} className="housing" />}
      <path d={outline(cover)} className="plate" />
      {zone && <path d={outline(zone)} className="zone" />}
      {beyond && <path d={outline(beyond)} className="clash" />}
      {/* Seen from above, the part underneath is out of sight. */}
      {housing && <path d={outline(housing)} className={front ? 'housing-line seen' : 'housing-line'} />}
      {!housing && <path d={path(profile)} className="profile" />}
    </>
  )
}

const round = ([x, y]: Vec2, r: number) => `M${x - r},${-y}a${r},${r} 0 1 0 ${2 * r},0a${r},${r} 0 1 0 ${-2 * r},0Z`

/** The surface hides the part of the inner circle that it reaches, so whatever is left of that circle is what is missing. */
function RingGlass({ center: [cx, cy], body, zone, short }: LensView & RingView) {
  return (
    <>
      <rect x={cx - 30} y={-cy - 30} width={60} height={60} className="bare" />
      {zone && <path d={round(zone.center, zone.outer) + round(zone.center, zone.inner)} fillRule="evenodd" className="zone" />}
      {zone && short && <path d={round(zone.center, zone.inner)} className="clash" />}
      <path d={round(body.at, body.radius)} className="dowel" />
      {zone && <path d={round(zone.center, zone.outer) + round(zone.center, zone.inner)} fillRule="evenodd" className="zone" />}
      <path d={`M${cx - 4},${-cy}h8M${cx},${-cy - 4}v8`} className="cross" />
      <circle cx={body.at[0]} cy={-body.at[1]} r={0.8} className="axis" />
    </>
  )
}

/** The ring and its cross stay as fine as they are, however far out the lens has to look. */
function MarkGlass({ center: [cx, cy], ring, spot, bad, reach = REACH }: LensView & MarkView) {
  const arm = reach * 0.07
  return (
    <>
      <rect x={cx - 2 * reach} y={-cy - 2 * reach} width={4 * reach} height={4 * reach} className="wall" />
      <circle cx={cx} cy={-cy} r={ring} className="zone" />
      {spot && <path d={`M${cx},${-cy}L${spot.at[0]},${-spot.at[1]}`} className={bad ? 'miss bad' : 'miss'} />}
      <path d={`M${cx - arm},${-cy}h${2 * arm}M${cx},${-cy - arm}v${2 * arm}`} className="cross" />
      {spot && <circle cx={spot.at[0]} cy={-spot.at[1]} r={reach * 0.075} className="beam" />}
    </>
  )
}

function PairGlass({ center: [cx, cy], own, mate, round: between, zones = [], profiles = [], touches = [], room, reach = REACH }: LensView & PairView) {
  return (
    <>
      <rect x={cx - 3 * reach} y={-cy - 3 * reach} width={6 * reach} height={6 * reach} className="bare" />
      {room && <path d={outline(room)} className="clash" />}
      {mate && <path d={outline(mate)} className="housing" />}
      {mate && <path d={outline(mate)} className="housing-line" />}
      <path d={outline(own)} className="plate" />
      {between && <circle cx={between.at[0]} cy={-between.at[1]} r={between.radius} className="dowel" />}
      {zones.map((z, i) => <path key={i} d={outline(z)} className="zone" />)}
      {profiles.map((p, i) => <path key={i} d={path(p)} className="profile" />)}
      {touches.map(([x, y], i) => <circle key={i} cx={x} cy={-y} r={reach * 0.045} className="touch" />)}
    </>
  )
}

function RoundGlass({ center: [cx, cy], opening, zone, axis, wheel, between, bad, reach = REACH }: LensView & RoundView) {
  const [inner, outer] = between ?? [0, 0]
  const past = wheel && between && bad ? crescent(wheel, { at: opening.at, radius: outer }) : []
  return (
    <>
      <rect x={cx - 3 * reach} y={-cy - 3 * reach} width={6 * reach} height={6 * reach} className="metal" />
      <circle cx={opening.at[0]} cy={-opening.at[1]} r={opening.radius} className="wall" />
      {between && <path d={round(opening.at, outer) + round(opening.at, inner)} fillRule="evenodd" className="zone" />}
      {between && bad && <path d={round(opening.at, inner)} className="clash" />}
      {wheel && <path d={round(wheel.at, wheel.radius)} className="dowel" />}
      {between && <path d={round(opening.at, outer) + round(opening.at, inner)} fillRule="evenodd" className="zone" />}
      {past.length > 0 && <path d={outline(past)} className="clash" />}
      {zone && <circle cx={zone.at[0]} cy={-zone.at[1]} r={zone.radius} className="zone" />}
      <path d={`M${cx - reach * 0.16},${-cy}h${reach * 0.32}M${cx},${-cy - reach * 0.16}v${reach * 0.32}`} className="cross" />
      {axis && <circle cx={axis[0]} cy={-axis[1]} r={reach * 0.042} className="axis" />}
    </>
  )
}

function PlugGlass({ center: [cx, cy], body, far, opening, zone, envelope, short }: LensView & PlugView) {
  return (
    <>
      <rect x={cx - 40} y={-cy - 40} width={80} height={80} className={opening ? 'metal' : 'bare'} />
      {opening && <circle cx={opening.at[0]} cy={-opening.at[1]} r={opening.radius} className="wall" />}
      <circle cx={body.at[0]} cy={-body.at[1]} r={body.radius} className="dowel" />
      {zone !== undefined && <circle cx={cx} cy={-cy} r={zone} className="zone" />}
      {envelope !== undefined && short && opening && <path d={round([cx, cy], envelope) + round([cx, cy], opening.radius)} fillRule="evenodd" className="clash" />}
      {envelope !== undefined && !short && <circle cx={cx} cy={-cy} r={envelope} className="clear" />}
      {far && <circle cx={far.at[0]} cy={-far.at[1]} r={far.radius} className="far" />}
      {far && <path d={`M${body.at[0]},${-body.at[1]}L${far.at[0]},${-far.at[1]}`} className="lean" />}
      <path d={`M${cx - 2.2},${-cy}h4.4M${cx},${-cy - 2.2}v4.4`} className="cross" />
      <circle cx={body.at[0]} cy={-body.at[1]} r={0.55} className="axis" />
    </>
  )
}

export function Lens({ view, place, at, radius, room, onMove, onDrop, onNext, turning, close, rests = false }: Props) {
  const grab = useRef<{ from: Vec2; offset: Vec2; moved: boolean } | undefined>(undefined)
  const { center: [cx, cy], caption, bad } = view
  const size = radius * 2 + 28
  // The bench and the handbook can each have a lens on the page.
  const glassId = `glass-${useId()}`
  const above = fromAbove(view)
  const words = `${place.name}: ${caption}`
  // About 7.7 pixels a letter, plus the paper around them.
  const over = Math.max(0, (words.length * 7.7 + 24) / 2 + 6 - room)

  const down = (e: PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    grab.current = { from: [e.clientX, e.clientY], offset: [at[0] - e.clientX, at[1] - e.clientY], moved: false }
  }
  const move = (e: PointerEvent) => {
    const g = grab.current
    if (!g) return
    const by: Vec2 = [e.clientX - g.from[0], e.clientY - g.from[1]]
    if (!g.moved && (scrollsPast(e) ? !sideways(by) : Math.hypot(...by) < 5)) return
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
    <div className={`lens${bad ? ' bad' : ''}${rests ? ' rests' : ''}`} style={{ left: at[0] - size / 2, top: at[1] - size / 2, width: size }}>
      <button type="button" aria-label={`Magnifying lens on ${place.where}. ${caption}. Press for the next ${place.next}, or drag it.`}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { grab.current = undefined }}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNext() } }}>
        {view.kind === 'close' && <canvas ref={close} style={{ width: radius * 2, height: radius * 2 }} />}
        <svg width={size} height={size} viewBox={`${-size / 2} ${-size / 2} ${size} ${size}`} aria-hidden="true">
          <g transform="rotate(38)">
            <rect x={radius + 8} y={-7} width={22} height={14} className="ferrule" />
            <rect x={radius + 28} y={-10} width={92} height={20} rx={9} className="handle" />
          </g>
          <path d={round([0, 0], radius + 10) + round([0, 0], radius)} fillRule="evenodd" className="ring" />
          {view.kind !== 'close' && <circle r={radius + 1} className="glass" />}
          <clipPath id={glassId}><circle r={radius} /></clipPath>
          <g clipPath={`url("#${glassId}")`}>
            <g transform={`scale(${radius / (view.reach ?? REACH)})`}>
              {/* The bench turns this one itself, after every picture. */}
              <g key={above ? 'above' : 'front'} ref={above ? turning : undefined} transform={above ? AT_HOME : undefined}>
                <g transform={`translate(${-cx},${cy})`}>
                  {view.kind === 'hole' ? <HoleGlass {...view} /> : view.kind === 'edge' ? <EdgeGlass {...view} /> : view.kind === 'plug' ? <PlugGlass {...view} /> : view.kind === 'mark' ? <MarkGlass {...view} /> : view.kind === 'pair' ? <PairGlass {...view} /> : view.kind === 'ring' ? <RingGlass {...view} /> : view.kind === 'round' ? <RoundGlass {...view} /> : null}
                </g>
              </g>
            </g>
          </g>
          <circle r={radius} className="rim" />
        </svg>
      </button>
      <span className="lens-caption" style={{ marginLeft: -over }}>{words}</span>
    </div>
  )
}
