import { useEffect, useMemo, useRef, useState } from 'react'
import { type Edge, patternHold, requireFeature, type Vec2, zoneDiameter } from '../engine'
import { CalloutPicture } from '../drawing/CalloutPicture'
import { formatMm } from '../drawing/format'
import { ModifierIcon } from '../drawing/symbols'
import { examplePlate } from '../handbook/load'
import type { Page } from '../handbook/schema'
import { axisFrames, leanRoom } from '../stage/example'
import { atTop, chooseFactor, exaggerate } from '../stage/exaggerate'
import { Stage } from '../stage/stage'
import { useDrift, useSize } from './hooks'
import { Lens } from './Lens'
import { livePose, type Made, readLive } from './live'
import { Rule } from './Rule'
import { exampleWords } from './words'

const MODIFIERS = [['M', 'Ⓜ'], ['L', 'Ⓛ'], [undefined, 'None']] as const

/** The live plate on a page of the handbook, with one rule to slide. */
export default function BookExample({ page, calm }: { page: Page; calm: boolean }) {
  const { slide, holes, callout, modifiers } = page.example
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const { width, height } = useSize(box)
  const [stage, setStage] = useState<Stage>()
  const [failed, setFailed] = useState(false)
  const [picked, setPicked] = useState(0)
  const [count, setCount] = useState(callout.count ?? 1)
  const [modifier, setModifier] = useState(callout.position?.modifier)
  const [made, setMade] = useState<Made>({ size: slide === 'size' ? (holes.size.min + holes.size.max) / 2 : holes.size.min, reach: slide === 'place' ? 0.5 : 1, lean: slide === 'lean' ? 0.6 : 0, face: 0, outline: 0 })

  const part = useMemo(() => examplePlate(page, { count, modifier }), [page, count, modifier])
  const pattern = requireFeature(part, 'holes', 'cylinders')
  const frames = axisFrames(part, 'holes')
  const hold = patternHold(part, 'holes')
  const zone = frames.position ? zoneDiameter(pattern, frames.position, made.size) : 0
  const show = useMemo(() => {
    // Smaller than any hole here, so that the zone, the clear ring and the wall are easy to tell apart.
    const reference = holes.size.min - 0.4
    return exaggerate(chooseFactor({ reference, size: holes.size, zone: (callout.position?.value ?? 0) + holes.size.max - holes.size.min, room: 22 }), reference)
  }, [holes, callout])
  const phase = useDrift(JSON.stringify([made, count, modifier]), !calm)
  const live = useMemo(() => readLive(part, 'holes', made.size, slide === 'lean' ? 'lean' : 'place', show), [part, made.size, slide, show])
  const { pose, body } = useMemo(() => livePose(live, made, show, phase, true), [live, made, show, phase])

  const plan = useMemo(() => {
    const whole = examplePlate(page)
    return { outline: whole.features.find((f): f is Edge => f.kind === 'edge')?.stations ?? [], centers: requireFeature(whole, 'holes', 'cylinders').centers }
  }, [page])
  useEffect(() => {
    if (!canvas.current) return
    let opened: Stage
    try {
      opened = new Stage(canvas.current, plan, () => undefined)
    } catch (error) {
      console.error(error)
      setFailed(true)
      return
    }
    setStage(opened)
    return () => { opened.dispose() }
  }, [plan])
  // The plate is small and stands left of the lens, so it is framed more closely than a puzzle is.
  useEffect(() => {
    if (!stage || width <= 0 || height <= 0) return
    const zoom = Math.min(width / 225, height / 130)
    const [w, h] = [zoom * 215, zoom * 188]
    stage.resize(width, height, { x: width * 0.37 - w / 2, y: height * 0.5 - 13 * zoom - h / 2, width: w, height: h })
  }, [stage, width, height])
  useEffect(() => { stage?.show({ pose, body, bounds: live.bounds, axes: true, moving: phase > 0 }) }, [stage, pose, body, live, phase])

  const index = Math.min(picked, pattern.centers.length - 1)
  const center = pattern.centers[index] as Vec2
  const wall = pose.cover.holes[index]
  const covered = live.zone?.members.includes(index)
  const radius = Math.min(78, Math.max(46, Math.min(width * 0.16, height * 0.26)))
  const at: Vec2 = [width - radius - 16, height - radius - 40]
  const vary = (change: Partial<Made>) => { setMade((old) => ({ ...old, ...change })) }
  const most = leanRoom(part, 'holes', pattern, hold, made)

  return (
    <div className="example">
      <div className="example-callout">
        <CalloutPicture part={part} feature="holes" />
        {modifiers && (
          <div className="modifier-choice" role="group" aria-label="Modifier on the tolerance">
            {MODIFIERS.map(([m, words]) => (
              <button key={words} type="button" aria-pressed={modifier === m} aria-label={m === 'M' ? 'At MMC' : m === 'L' ? 'At LMC' : 'No modifier'} onClick={() => { setModifier(m) }}>
                {m ? <ModifierIcon letter={m} size={26} /> : words}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="example-stage" ref={box}>
        <canvas ref={canvas} role="img" aria-label="A plate with holes on the bench, and the zone that each axis must stay in." />
        {failed && <p className="slip-note">This browser cannot show the 3D plate. The lens still works.</p>}
        {wall && width > 0 && (
          <Lens index={index} total={pattern.centers.length} at={at} radius={radius} room={width - at[0]} onMove={() => undefined} onDrop={() => undefined}
            onNext={() => { setPicked((index + 1) % pattern.centers.length) }}
            view={{
              center, hole: atTop(wall),
              ...(Math.hypot(wall.top[0] - wall.bottom[0], wall.top[1] - wall.bottom[1]) > 0.05 && { far: { at: wall.bottom, radius: wall.radius } }),
              zone: covered ? live.zone : undefined, clear: covered && slide === 'size' ? live.clear?.radius : undefined,
              caption: covered ? 'from above' : 'free to wander',
            }} />
        )}
      </div>
      {slide === 'count' ? (
        <Rule kind="drawing" label="Count on the callout" value={count} min={1} max={pattern.centers.length} step={1} spoken={`${count}X`}
          readout={<span className="reading" aria-hidden="true">{count}X</span>} onChange={setCount} />
      ) : slide === 'size' ? (
        <Rule kind="part" label="Hole size, as made" value={made.size} min={holes.size.min} max={holes.size.max} step={0.01} spoken={`${formatMm(made.size)} millimetres`}
          readout={<span className="reading" aria-hidden="true">⌀{formatMm(made.size)}</span>} onChange={(size) => { vary({ size }) }} />
      ) : slide === 'place' ? (
        <Rule kind="part" label="Hole position, as made" value={made.reach} min={0} max={1} step={0.02} ends={['true position', 'edge of zone']} spoken={`${formatMm((made.reach * zone) / 2)} millimetres off`}
          readout={<span className="reading" aria-hidden="true">{((made.reach * zone) / 2).toFixed(2)} off</span>} onChange={(reach) => { vary({ reach }) }} />
      ) : (
        <Rule kind="part" label="Hole lean, as made" value={made.lean} min={0} max={1} step={0.02} ends={['upright', 'most allowed']} spoken={`${formatMm(made.lean * most)} millimetres from end to end`}
          readout={<span className="reading" aria-hidden="true">{(made.lean * most).toFixed(2)} lean</span>} onChange={(lean) => { vary({ lean }) }} />
      )}
      <p className="example-words" aria-live="polite">{exampleWords(slide, part, 'holes', made.size)}</p>
    </div>
  )
}
