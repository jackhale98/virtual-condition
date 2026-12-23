import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { controlsOn, featureBounds, firstSegment, type Part, patternHold, requireFeature, type SectionLine, type Vec2, zoneDiameter } from '../engine'
import { formatMm } from '../drawing/format'
import { exampleState } from '../stage/example'
import { atTop, clearance, type Exaggeration } from '../stage/exaggerate'
import { type Bounds, type Look, type Point3, Stage } from '../stage/stage'
import { HEIGHTS, type Pose, type Timeline } from '../stage/timeline'
import { useDrift, useSize } from './hooks'
import { Lens, type LensView } from './Lens'
import type { Note } from './words'

export type Scene =
  | { kind: 'live'; part: Part; size: number; reach: number }
  | { kind: 'release'; timeline: Timeline; section: SectionLine; time: number; playing: boolean; focus: number; scrapping: boolean }

type Props = {
  scene: Scene
  feature: string
  outline: readonly Vec2[]
  centers: readonly Vec2[]
  show: Exaggeration
  notes: readonly Note[]
  /** How much of the left side is covered by the drawing. */
  covered: number
  small: boolean
  calm: boolean
  children?: ReactNode
}

/** How far an uncontrolled axis is shown wandering, in mm. Only an illustration, since nothing limits it. */
const LOOSE = 0.35

export default function Bench({ scene, feature, outline, centers, show, notes, covered, small, calm, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const tags = useRef<(HTMLDivElement | null)[]>([])
  const strings = useRef<(SVGGElement | null)[]>([])
  const link = useRef<SVGPathElement>(null)
  const [stage, setStage] = useState<Stage>()
  const [failed, setFailed] = useState(false)
  const [turned, setTurned] = useState(false)
  const [picked, setPicked] = useState(0)
  const [held, setHeld] = useState<Vec2>()
  const { width, height } = useSize(box)
  const part = scene.kind === 'live' ? scene.part : undefined
  const phase = useDrift(scene.kind === 'live' ? `${JSON.stringify(scene.part.controls)}${scene.size}${scene.reach}` : '', scene.kind === 'live' && !calm)

  const live = useMemo(() => {
    if (!part || scene.kind !== 'live') return undefined
    const pattern = requireFeature(part, feature, 'cylinders')
    const hold = patternHold(part, feature)
    const position = controlsOn(part, feature).find((c) => c.characteristic === 'position' && c.target.attach === 'size')
    const segment = position && firstSegment(position)
    const members = Array.from({ length: hold.covered }, (_, i) => i)
    const { size, reach } = scene
    const zone = segment && hold.located !== 'no'
      ? { radius: show.length(zoneDiameter(pattern, segment, size)) / 2, stated: show.length(segment.value) / 2, shape: hold.located, members }
      : undefined
    const inner = segment && hold.located === 'round' ? featureBounds(pattern, segment).inner.diameter : 0
    const clear = inner > 0 ? { radius: show.radius(inner), members } : undefined
    return { pattern, hold, segment, size, reach, zone, clear }
  }, [part, scene, feature, show])

  const pose: Pose = useMemo(() => {
    if (scene.kind === 'release') return scene.timeline.poseAt(scene.time)
    if (!live) throw new Error('Nothing to show')
    const states = exampleState(live.pattern, live.segment, live.hold, { size: live.size, reach: live.reach, phase, loose: LOOSE })
    return {
      cover: { holes: states.map((s, i) => show.cylinder(live.pattern.centers[i] as Vec2, s)), lift: HEIGHTS.float, aside: 0, shift: [0, 0], turn: 0, tip: 0 },
      base: { pins: live.pattern.centers.map((c) => ({ top: c, bottom: c, radius: show.radius(show.reference) })), aside: 0 },
      gauge: { radius: 0, rise: 0, aside: -1 }, crate: { aside: -1 }, mark: 0, cut: false, view: 0, clash: 0, left: 6,
    }
  }, [scene, live, phase, show])

  // ---- what the lens shows ----
  const release = scene.kind === 'release' ? scene.timeline : undefined
  const focus = scene.kind === 'release' ? scene.focus : undefined
  useEffect(() => {
    // Each release starts with the lens back in its place, on the hole that decides the result.
    if (!release || focus === undefined) return
    setHeld(undefined)
    setPicked(focus)
  }, [release, focus])
  const hole = picked
  const center = centers[hole] as Vec2
  const wall = pose.cover.holes[hole]
  const lensView: LensView | undefined = useMemo(() => {
    if (!wall) return undefined
    const top = atTop(wall)
    if (scene.kind === 'release') {
      const dowel = Math.abs(pose.base.aside) < 0.5 ? pose.base.pins[hole] : undefined
      const gauge = Math.abs(pose.gauge.aside) < 0.5 && pose.gauge.rise > 0.5 ? { top: center, bottom: center, radius: pose.gauge.radius } : undefined
      const pin = dowel ?? gauge
      // On diameter, like every other number in the game.
      const gap = pin && (2 * clearance(pin, wall)) / show.factor
      const bad = gap !== undefined && gap < -5e-4 && pose.clash > 0.5
      const caption = scene.scrapping ? 'fits, but scrapped' : gap === undefined ? 'as the shop made it' : gap > 5e-4 ? `${formatMm(gap)} to spare`
        : gap > -5e-4 ? 'just touches' : bad ? `overlap ${formatMm(-gap)}` : 'dowel in the way'
      return { center, hole: top, pin: pin && atTop(pin), gauge: !dowel, caption, bad }
    }
    const off = Math.hypot(top.at[0] - center[0], top.at[1] - center[1]) / show.factor
    const covers = live?.zone?.members.includes(hole)
    return {
      center, hole: top,
      zone: covers ? live?.zone : undefined,
      clear: covers ? live?.clear?.radius : undefined,
      caption: covers ? `axis ${formatMm(Math.round(off * 100) / 100)} off` : 'free to wander',
    }
  }, [wall, pose, scene, live, hole, center, show])

  // ---- layout ----
  const radius = Math.min(92, Math.max(48, (width - covered) * 0.108))
  const rest: Vec2 = [width - radius - (small ? 16 : 24), height - radius - 46]
  const at = held ?? rest

  /** Runs after every picture, so that strings and tags follow the parts. */
  const follow = useRef<() => void>(() => undefined)
  const followNow = useCallback(() => {
    const frame = box.current?.getBoundingClientRect()
    if (!stage || !frame) return
    const local = (r: DOMRect) => ({ left: r.left - frame.left, right: r.right - frame.left, top: r.top - frame.top, bottom: r.bottom - frame.top })
    const { holes, lift } = pose.cover
    const top = lift + HEIGHTS.cover
    const reachOf = live?.hold.covered ?? 0
    const held = holes.map((h, i) => ({ i, x: stage.project([h.top[0], h.top[1], top])[0] })).sort((a, b) => a.x - b.x)
    notes.forEach((note, n) => {
      const [tag, string] = [tags.current[n], strings.current[n]]
      if (!tag || !string) return
      // A tag about loose holes hangs from a loose one, and the others from a hole that is held.
      const wanted = held.find(({ i }) => (note.about === 'loose' && reachOf < holes.length ? i >= reachOf : i < reachOf)) ?? held[0]
      if (!wanted) return
      const target = centers[wanted.i] as Vec2
      const axis = (holes[wanted.i]?.top ?? target) as Vec2
      const point: Point3 = note.about === 'zone' ? [target[0], target[1], top + 24]
        : note.about === 'boundary' ? [target[0] - Math.SQRT1_2 * (live?.clear?.radius ?? 0), target[1] - Math.SQRT1_2 * (live?.clear?.radius ?? 0), top + 0.6]
        : [axis[0], axis[1], top]
      const [x, y] = stage.project(point)
      const edge = local(tag.getBoundingClientRect())
      const [sx, sy] = n === 0 ? [edge.right - 14, (edge.top + edge.bottom) / 2] : [edge.right - 20, edge.top + 14]
      const sag = 26 + Math.abs(x - sx) * 0.12
      const d = `M${sx},${sy}C${sx + (x - sx) * 0.25},${sy + (n === 0 ? sag : -sag)} ${x + (sx - x) * 0.15},${y + (n === 0 ? sag * 0.4 : sag)} ${x},${y}`
      for (const path of string.querySelectorAll('path')) path.setAttribute('d', d)
      string.querySelector('circle')?.setAttribute('transform', `translate(${x},${y})`)
    })
    if (link.current) {
      const [x, y] = stage.project([wall?.top[0] ?? center[0], wall?.top[1] ?? center[1], top])
      const d = Math.hypot(x - at[0], y - at[1]) || 1
      const from = (radius + 12) / d
      link.current.setAttribute('d', d < radius + 26 ? '' : `M${at[0] + (x - at[0]) * from},${at[1] + (y - at[1]) * from}L${x - ((x - at[0]) / d) * 9},${y - ((y - at[1]) / d) * 9}m-0.1,0h0.2`)
    }
  }, [stage, pose, live, notes, centers, center, wall, at, radius])
  useLayoutEffect(() => {
    follow.current = followNow
    followNow()
  }, [followNow, width, height])

  // ---- the 3D stage ----
  useEffect(() => {
    if (!canvas.current) return
    let made: Stage
    try {
      made = new Stage(canvas.current, { outline, centers }, () => { follow.current() })
    } catch (error) {
      console.error(error)
      setFailed(true)
      return
    }
    setStage(made)
    return () => { made.dispose() }
  }, [outline, centers])
  useEffect(() => {
    if (stage && width > 0 && height > 0) stage.resize(width, height, { x: covered, y: 0, width: width - covered, height })
  }, [stage, width, height, covered])
  const bounds: Bounds | undefined = useMemo(() => live && { ...(live.zone && { zone: live.zone }), ...(live.clear && { clear: live.clear }) }, [live])
  const lastPhase = useRef(phase)
  useEffect(() => {
    const moving = scene.kind === 'release' ? scene.playing : phase !== lastPhase.current
    lastPhase.current = phase
    const look: Look = { pose, moving, axes: scene.kind === 'live', ...(bounds && { bounds }), ...(scene.kind === 'release' && { section: scene.section }) }
    stage?.show(look)
  }, [stage, pose, bounds, scene, phase])

  const orbit = (dx: number, dy: number) => {
    stage?.orbit(dx, dy)
    setTurned(stage?.turned ?? false)
  }
  const drag = useRef<Vec2 | undefined>(undefined)

  const nearest = (to: Vec2) => {
    if (!stage) return undefined
    const top = pose.cover.lift + HEIGHTS.cover
    return centers.map((c, i) => ({ i, p: stage.project([c[0], c[1], top]) }))
      .map(({ i, p }) => ({ i, p, d: Math.hypot(p[0] - to[0], p[1] - to[1]) })).sort((a, b) => a.d - b.d)[0]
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
      <canvas ref={canvas} tabIndex={0} role="img" aria-label="The cover and the base on the bench. Use the arrow keys to turn the view."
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
      {notes.map((note, i) => (
        <div key={i} ref={(e) => { tags.current[i] = e }} className={`tag ${i === 0 ? 'first' : 'second'} ${note.about}`} style={{ left: covered + (small ? 12 : 24) }}>
          <h3>{note.head}</h3>
          <p>{note.body}</p>
        </div>
      ))}
      <svg className="strings" aria-hidden="true">
        <path ref={link} className="lens-link" />
        {notes.map((note, i) => (
          <g key={`${note.about}${i}`} ref={(e) => { strings.current[i] = e }}>
            <path className="string" /><path className="string core" /><circle r={5} className="knot" />
          </g>
        ))}
      </svg>
      {lensView && width > 0 && (
        <Lens view={lensView} index={hole} total={centers.length} at={at} radius={radius} onMove={moveLens} onDrop={dropLens}
          onNext={() => { setPicked((picked + 1) % centers.length); setHeld(undefined) }} />
      )}
      {turned && <button type="button" className="paper-button reset" onClick={() => { stage?.resetView(); setTurned(false) }}>Reset view</button>}
      {children}
    </div>
  )
}
