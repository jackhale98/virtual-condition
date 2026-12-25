import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Vec2 } from '../engine'
import type { Shot } from '../stage/stage'
import type { Director } from './acts/director'
import { aimDirector } from './acts/aim-bench'
import { boreDirector } from './acts/bore-bench'
import { builtDirector } from './acts/built-bench'
import { edgeDirector } from './acts/edge-bench'
import { holesDirector } from './acts/holes-bench'
import { lowerDirector } from './acts/lower-bench'
import { mountDirector } from './acts/mount-bench'
import { plugDirector } from './acts/plug-bench'
import { railDirector } from './acts/rail-bench'
import { rotorDirector } from './acts/rotor-bench'
import { rowDirector } from './acts/row-bench'
import { screwDirector } from './acts/screws-bench'
import { shaftDirector } from './acts/shaft-bench'
import { shellsDirector } from './acts/shells-bench'
import { skinDirector } from './acts/skin-bench'
import { slabDirector } from './acts/slab-bench'
import { turboDirector } from './acts/turbo-bench'
import type { Scene } from './acts/types'
import { useDrift, useSize } from './hooks'
import { Lens, type LensView, turnedTo } from './Lens'
import { useStage } from './useStage'
import type { Note } from './words'

type Props<S> = {
  scene: S
  /** What the player's part is called. */
  part: string
  notes: readonly Note[]
  /** What each rule under the bench reads. */
  readings: Readonly<Record<string, string>>
  /** How much of the left side is covered by the drawing. */
  covered: number
  small: boolean
  calm: boolean
  children?: ReactNode
}

/** The bench with its lens and tags. The half of the act that knows this kind of part says what is on it. */
export default function Bench({ scene, ...rest }: Props<Scene>) {
  switch (scene.kind) {
    case 'aim': return <BenchView key="aim" scene={scene} director={aimDirector} {...rest} />
    case 'lower': return <BenchView key="lower" scene={scene} director={lowerDirector} {...rest} />
    case 'holes': return <BenchView key="holes" scene={scene} director={holesDirector} {...rest} />
    case 'edge': return <BenchView key="edge" scene={scene} director={edgeDirector} {...rest} />
    case 'bore': return <BenchView key="bore" scene={scene} director={boreDirector} {...rest} />
    case 'built': return <BenchView key="built" scene={scene} director={builtDirector} {...rest} />
    case 'mount': return <BenchView key="mount" scene={scene} director={mountDirector} {...rest} />
    case 'plug': return <BenchView key="plug" scene={scene} director={plugDirector} {...rest} />
    case 'rail': return <BenchView key="rail" scene={scene} director={railDirector} {...rest} />
    case 'rotor': return <BenchView key="rotor" scene={scene} director={rotorDirector} {...rest} />
    case 'row': return <BenchView key="row" scene={scene} director={rowDirector} {...rest} />
    case 'skin': return <BenchView key="skin" scene={scene} director={skinDirector} {...rest} />
    case 'slab': return <BenchView key="slab" scene={scene} director={slabDirector} {...rest} />
    case 'screws': return <BenchView key="screws" scene={scene} director={screwDirector} {...rest} />
    case 'shells': return <BenchView key="shells" scene={scene} director={shellsDirector} {...rest} />
    case 'turbo': return <BenchView key="turbo" scene={scene} director={turboDirector} {...rest} />
    case 'shaft': return <BenchView key="shaft" scene={scene} director={shaftDirector} {...rest} />
  }
}

/** How much of the bench a close-up shows, in mm from its middle to its rim. */
const CLOSE = 9

function BenchView<S extends Scene, L>({ scene, director, part, notes, readings, covered, small, calm, children }: Props<S> & { director: Director<S, L> }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const tags = useRef<(HTMLDivElement | null)[]>([])
  const strings = useRef<(SVGGElement | null)[]>([])
  const letters = useRef<(HTMLSpanElement | null)[]>([])
  const link = useRef<SVGPathElement>(null)
  const [turned, setTurned] = useState(false)
  const [picked, setPicked] = useState(0)
  const [held, setHeld] = useState<Vec2>()
  /** On a small screen the tags show only their heads, and one at a time opens. */
  const [opened, setOpened] = useState<number>()
  const { width, height } = useSize(box)
  const plan: S['plan'] = scene.plan
  const usual = useMemo(() => director.spots(plan), [director, plan])
  const playing = scene.mode === 'release'
  const phase = useDrift(playing ? '' : JSON.stringify([scene.part.controls, scene.made]), !playing && !calm)
  const now = useMemo(() => director.moment(scene, phase), [director, scene, phase])
  const glass = useRef<HTMLCanvasElement>(null)
  const turning = useRef<SVGGElement>(null)

  // ---- the lens ----
  const release = playing ? scene.timeline : undefined
  const focus = playing ? scene.focus : undefined
  useEffect(() => {
    // Each release starts with the lens back in its place, on the spot that decides the result.
    if (!release || focus === undefined) return
    setHeld(undefined)
    setPicked(focus)
  }, [release, focus])

  const radius = Math.min(92, Math.max(48, (width - covered) * 0.108)) * (now.low ? 0.86 : 1)
  const rest: Vec2 = [width - radius - (small ? 16 : 24), now.low ? radius + (small ? 14 : 22) : height - radius - 46]
  const at = held ?? rest

  // ---- the 3D stage ----
  const lastPhase = useRef(phase)
  const shot = useMemo((): Shot<L> => {
    const moving = playing ? scene.playing : phase !== lastPhase.current
    return { moment: now.look, view: now.view, moving }
  }, [now, scene, phase, playing])
  useEffect(() => { lastPhase.current = phase }, [phase])
  /** Runs after every picture, so that strings, tags and letters follow the parts. */
  const follow = useRef<() => void>(() => undefined)
  const open = useCallback(() => director.scenery(plan), [director, plan])
  const { stage, failed } = useStage(canvas, open, shot, () => { follow.current() })
  useEffect(() => {
    if (stage && width > 0 && height > 0) stage.resize(width, height, { x: covered, y: 0, width: width - covered, height })
  }, [stage, width, height, covered])

  // Without a 3D picture there is nothing to enlarge, so the lens then keeps to the player's own feature.
  const close = stage ? now.close : undefined
  const spots = close?.map((c) => ({ ...c, next: 'place' })) ?? now.spots ?? usual
  const chosen = picked % spots.length
  const closeUp = close?.[chosen]
  const place = spots[chosen]
  const drawn = useMemo(() => now.lens(chosen), [now, chosen])
  const view: LensView | undefined = closeUp ? { kind: 'close', center: [0, 0], caption: closeUp.caption ?? readings[closeUp.slider] ?? 'as drawn' } : drawn
  useEffect(() => {
    if (!stage) return
    stage.magnify(closeUp && glass.current ? { canvas: glass.current, at: closeUp.at, reach: CLOSE } : undefined)
  }, [stage, closeUp, radius])

  const followNow = useCallback(() => {
    const frame = box.current?.getBoundingClientRect()
    if (!stage || !frame) return
    const local = (r: DOMRect) => ({ left: r.left - frame.left, right: r.right - frame.left, top: r.top - frame.top, bottom: r.bottom - frame.top })
    now.flags?.forEach(({ at: point }, i) => {
      const [x, y] = stage.project(point)
      const letter = letters.current[i]
      if (letter) letter.style.transform = `translate(${x}px, ${y}px)`
    })
    notes.forEach((note, n) => {
      const [tag, string] = [tags.current[n], strings.current[n]]
      if (!tag || !string) return
      const point = now.tie(note, (p) => stage.project(p))
      // Some notes are about everything in the picture, so they hang by themselves.
      string.style.display = point ? '' : 'none'
      if (!point) return
      const [x, y] = stage.project(point)
      const edge = local(tag.getBoundingClientRect())
      const [sx, sy] = n === 0 ? [edge.right - 14, (edge.top + edge.bottom) / 2] : [edge.right - 20, edge.top + 14]
      const sag = 26 + Math.abs(x - sx) * 0.12
      const d = `M${sx},${sy}C${sx + (x - sx) * 0.25},${sy + (n === 0 ? sag : -sag)} ${x + (sx - x) * 0.15},${y + (n === 0 ? sag * 0.4 : sag)} ${x},${y}`
      for (const path of string.querySelectorAll('path')) path.setAttribute('d', d)
      string.querySelector('circle')?.setAttribute('transform', `translate(${x},${y})`)
    })
    turning.current?.setAttribute('transform', turnedTo(stage.right))
    const spot = closeUp ? { now: closeUp.at } : now.spot(chosen)
    // No lens, no line to it.
    if (link.current && !(view && spot)) link.current.setAttribute('d', '')
    else if (link.current && spot) {
      const [x, y] = stage.project(spot.now)
      const d = Math.hypot(x - at[0], y - at[1]) || 1
      const from = (radius + 12) / d
      link.current.setAttribute('d', d < radius + 26 ? '' : `M${at[0] + (x - at[0]) * from},${at[1] + (y - at[1]) * from}L${x - ((x - at[0]) / d) * 9},${y - ((y - at[1]) / d) * 9}m-0.1,0h0.2`)
    }
  }, [stage, now, notes, chosen, closeUp, view, at, radius])
  useLayoutEffect(() => {
    follow.current = followNow
    followNow()
  }, [followNow, width, height, opened, small])

  const orbit = (dx: number, dy: number) => {
    stage?.orbit(dx, dy)
    setTurned(stage?.turned ?? false)
  }
  const drag = useRef<Vec2 | undefined>(undefined)

  const nearest = (to: Vec2) => {
    if (!stage) return undefined
    return spots.flatMap((_, i) => {
      const home = close?.[i]?.at ?? now.spot(i)?.home
      if (!home) return []
      const p = stage.project(home)
      return [{ i, p, d: Math.hypot(p[0] - to[0], p[1] - to[1]) }]
    }).sort((a, b) => a.d - b.d)[0]
  }
  const moveLens = (to: Vec2) => {
    const inside: Vec2 = [Math.max(covered + 30, Math.min(width - 30, to[0])), Math.max(30, Math.min(height - 30, to[1]))]
    setHeld(inside)
    const near = nearest(inside)
    if (near && near.d < radius * 0.9) setPicked(near.i)
  }
  const dropLens = () => {
    const near = held && nearest(held)
    if (held && Math.hypot(held[0] - rest[0], held[1] - rest[1]) < radius) setHeld(undefined)
    else if (near && near.d < radius * 0.9) setHeld([near.p[0], near.p[1]])
  }

  return (
    <div className="bench" ref={box}>
      <canvas ref={canvas} tabIndex={0} role="img" aria-label={`The ${part} and what it goes on, on the bench. Use the arrow keys to turn the view.`}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = [e.clientX, e.clientY] }}
        onPointerMove={(e) => {
          const from = drag.current
          if (!from) return
          orbit(e.clientX - from[0], e.clientY - from[1])
          drag.current = [e.clientX, e.clientY]
        }}
        onPointerUp={() => { drag.current = undefined }} onPointerCancel={() => { drag.current = undefined }}
        onKeyDown={(e) => {
          const by = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] }[e.key]
          if (!by) return
          e.preventDefault()
          orbit(by[0] ?? 0, by[1] ?? 0)
        }} />
      {failed && <p className="slip-note">This browser cannot show the 3D bench. The drawing, the lens and the shop still work.</p>}
      {stage && now.flags?.map(({ letter }, i) => <span key={letter} ref={(e) => { letters.current[i] = e }} className="flag" aria-hidden="true">{letter}</span>)}
      {notes.map((note, i) => { const folds = small || (now.low && i > 0); return (
        <div key={i} ref={(e) => { tags.current[i] = e }} className={`tag ${i === 0 ? 'first' : 'second'} ${note.about}${folds ? opened === i ? ' folds open' : ' folds' : ''}`} style={{ left: covered + (small ? 12 : 24) }}>
          <h3>{folds ? <button type="button" aria-expanded={opened === i} onClick={() => { setOpened(opened === i ? undefined : i) }}>{note.head}</button> : note.head}</h3>
          {(!folds || opened === i) && <p>{note.body}</p>}
        </div>
      ) })}
      <svg className="strings" aria-hidden="true">
        <path ref={link} className="lens-link" />
        {notes.map((note, i) => (
          <g key={`${note.about}${i}`} ref={(e) => { strings.current[i] = e }}>
            <path className="string" /><path className="string core" /><circle r={5} className="knot" />
          </g>
        ))}
      </svg>
      {view && place && width > 0 && (
        <Lens view={view} place={place} at={at} radius={radius} room={width - at[0]} turning={turning} close={glass} rests={!held} onMove={moveLens} onDrop={dropLens}
          onNext={() => { setPicked((chosen + 1) % spots.length); setHeld(undefined) }} />
      )}
      {turned && <button type="button" className={`paper-button reset${now.low ? ' low' : ''}`} onClick={() => { stage?.resetView(); setTurned(false) }}>Reset view</button>}
      {children}
    </div>
  )
}
