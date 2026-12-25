import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Vec2 } from '../engine'
import { CalloutPicture } from '../drawing/CalloutPicture'
import { ModifierIcon } from '../drawing/symbols'
import type { Page } from '../handbook/schema'
import type { Director } from './acts/director'
import { aimDirector } from './acts/aim-bench'
import { boreDirector } from './acts/bore-bench'
import { builtDirector } from './acts/built-bench'
import { edgeDirector } from './acts/edge-bench'
import { exampleFor } from './acts/example'
import { holesDirector } from './acts/holes-bench'
import { pinDirector } from './acts/pin-bench'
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
import type { PinScene, Scene } from './acts/types'
import { useDrift, useSize } from './hooks'
import { Lens, turnedTo } from './Lens'
import { Rule } from './Rule'
import { useStage } from './useStage'

const MODIFIERS = [['M', 'Ⓜ'], ['L', 'Ⓛ'], [undefined, 'None']] as const

/** The live part on a page of the handbook, with one rule to slide. */
export default function BookExample({ page, calm }: { page: Page; calm: boolean }) {
  const example = useMemo(() => exampleFor(page), [page])
  const [{ value, modifier }, setState] = useState(example.start)
  const { part, scene, slider, words } = useMemo(() => example.show(value, modifier), [example, value, modifier])
  const { readout, key, ...rule } = slider
  return (
    <div className="example">
      <div className="example-callout">
        {[example.feature, ...(example.next ? [example.next] : [])].map((feature) => <CalloutPicture key={feature} part={part} feature={feature} between={example.next !== undefined} />)}
        {example.modifiers && (
          <div className="modifier-choice" role="group" aria-label="Modifier on the tolerance">
            {MODIFIERS.map(([m, name]) => (
              <button key={name} type="button" aria-pressed={modifier === m} aria-label={m === 'M' ? 'At MMC' : m === 'L' ? 'At LMC' : 'No modifier'} onClick={() => { setState({ value, modifier: m }) }}>
                {m ? <ModifierIcon letter={m} size={26} /> : name}
              </button>
            ))}
          </div>
        )}
      </div>
      {scene.kind === 'holes' ? <Picture scene={scene} director={holesDirector} calm={calm} />
        : scene.kind === 'aim' ? <Picture scene={scene} director={aimDirector} calm={calm} />
        : scene.kind === 'edge' ? <Picture scene={scene} director={edgeDirector} calm={calm} />
        : scene.kind === 'bore' ? <Picture scene={scene} director={boreDirector} calm={calm} />
        : scene.kind === 'built' ? <Picture scene={scene} director={builtDirector} calm={calm} />
        : scene.kind === 'lower' ? <Picture scene={scene} director={lowerDirector} calm={calm} />
        : scene.kind === 'mount' ? <Picture scene={scene} director={mountDirector} calm={calm} />
        : scene.kind === 'plug' ? <Picture scene={scene} director={plugDirector} calm={calm} />
        : scene.kind === 'rail' ? <Picture scene={scene} director={railDirector} calm={calm} />
        : scene.kind === 'row' ? <Picture scene={scene} director={rowDirector} calm={calm} />
        : scene.kind === 'rotor' ? <Picture scene={scene} director={rotorDirector} calm={calm} />
        : scene.kind === 'skin' ? <Picture scene={scene} director={skinDirector} calm={calm} />
        : scene.kind === 'slab' ? <Picture scene={scene} director={slabDirector} calm={calm} />
        : scene.kind === 'screws' ? <Picture scene={scene} director={screwDirector} calm={calm} />
        : scene.kind === 'shells' ? <Picture scene={scene} director={shellsDirector} calm={calm} />
        : scene.kind === 'turbo' ? <Picture scene={scene} director={turboDirector} calm={calm} />
        : scene.kind === 'shaft' ? <Picture scene={scene} director={shaftDirector} calm={calm} />
        : <Picture scene={scene} director={pinDirector} calm={calm} />}
      <Rule key={key} {...rule} readout={<span className="reading" aria-hidden="true">{readout}</span>} onChange={(to) => { setState({ value: to, modifier }) }} />
      <p className="example-words" aria-live="polite">{words}</p>
    </div>
  )
}

function Picture<S extends Scene | PinScene, L>({ scene, director, calm }: { scene: S; director: Director<S, L>; calm: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const letters = useRef<(HTMLSpanElement | null)[]>([])
  const { width, height } = useSize(box)
  const [picked, setPicked] = useState(0)
  const plan: S['plan'] = scene.plan
  const phase = useDrift(scene.mode === 'live' ? JSON.stringify([scene.part.controls, scene.part.features, 'made' in scene ? scene.made : scene.size]) : '', !calm)
  const now = useMemo(() => director.moment(scene, phase), [director, scene, phase])
  const spots = useMemo(() => director.spots(plan), [director, plan])
  const open = useCallback(() => director.scenery(plan), [director, plan])
  const shot = useMemo(() => ({ moment: now.look, view: now.view, moving: phase > 0 }), [now, phase])
  const place = useRef<() => void>(() => undefined)
  const turning = useRef<SVGGElement>(null)
  const { stage, failed } = useStage(canvas, open, shot, () => { place.current() })
  useEffect(() => {
    place.current = () => {
      if (stage) turning.current?.setAttribute('transform', turnedTo(stage.right))
      now.flags?.forEach(({ at }, i) => {
        const [x, y] = stage?.project(at) ?? [0, 0]
        const letter = letters.current[i]
        if (letter) letter.style.transform = `translate(${x}px, ${y}px)`
      })
    }
    place.current()
  }, [stage, now])
  // The part is small and stands left of the lens if there is one, so it is framed more closely than a puzzle is.
  const lensed = spots.length > 0
  const tall = scene.kind === 'plug' && scene.mode === 'live' && !scene.inside
  useEffect(() => {
    if (!stage || width <= 0 || height <= 0) return
    if (!lensed) {
      stage.resize(width, height, { x: 0, y: 0, width, height })
      return
    }
    // An indicator stands on the shaft, so that needs more room above it. A rod or a boss by itself stands taller than a plate.
    const [close, down] = scene.kind === 'shaft' ? [0.84, 5] : scene.kind === 'lower' ? [0.92, -6] : scene.kind === 'turbo' ? [0.68, -2] : tall ? [1, -31] : [1, -13]
    const zoom = close * Math.min(width / 225, height / 130)
    const [w, h] = [zoom * 215, zoom * 188]
    stage.resize(width, height, { x: width * 0.37 - w / 2, y: height * 0.5 + down * zoom - h / 2, width: w, height: h })
  }, [stage, width, height, lensed, tall, scene.kind])

  const radius = Math.min(78, Math.max(46, Math.min(width * 0.16, height * 0.26)))
  const at: Vec2 = [width - radius - 16, height - radius - 40]
  const [view, spot] = [now.lens(picked), spots[picked]]
  return (
    <div className="example-stage" ref={box}>
      <canvas ref={canvas} role="img" aria-label="The example part on the bench, with the zone it must stay in." />
      {failed && <p className="slip-note">This browser cannot show the 3D part. The lens still works.</p>}
      {stage && now.flags?.map(({ letter }, i) => <span key={letter} ref={(e) => { letters.current[i] = e }} className="flag" aria-hidden="true">{letter}</span>)}
      {view && spot && width > 0 && (
        <Lens view={view} place={spot} at={at} radius={radius} room={width - at[0]} turning={turning} onMove={() => undefined} onDrop={() => undefined} onNext={() => { setPicked((picked + 1) % spots.length) }} />
      )}
    </div>
  )
}
