import { controlsOn, type Part } from '../engine'
import { frameShape, frameWords } from './cells'
import { Between } from './Between'
import { formatLimits } from './format'
import { FrameShapes } from './shapes'

/** A size callout with the frames under it, as it would look on a drawing. `between` adds the letters where the surface starts and ends. */
export function CalloutPicture({ part, feature, size = 22, between = false }: { part: Part; feature: string; size?: number; between?: boolean }) {
  const found = part.features.find((f) => f.id === feature)
  const limits = found?.kind === 'cylinders' && found.thread ? found.thread : found && 'size' in found ? `${found.kind === 'slab' ? '' : '⌀'}${formatLimits(found.size)}` : ''
  const stated = found?.kind === 'cylinders' ? found.statedCount : 1
  const frames = controlsOn(part, feature).map((control) => ({ control, shape: frameShape(control, size) }))
  const letters = between && found?.kind === 'edge' ? found.between : undefined
  const line = frames[0]?.shape.height ?? 0
  const count = stated > 1 ? `${stated}X ` : ''
  const top = limits ? size * 1.5 : 2
  const [width, height] = [Math.max(limits ? size * 12 : 0, ...frames.map((f) => f.shape.width + 4)), top + frames.length * line + 4 + (letters ? size : 0)]
  return (
    <svg className="drawing callout-picture" viewBox={`0 0 ${width} ${height}`} width={width} height={height} role="img"
      aria-label={`${limits ? `${count}${limits}. ` : ''}${frames.map((f) => frameWords(f.control)).join('. ')}${letters ? `, from ${letters.join(' to ')}` : ''}.`}>
      {limits && <text x={2} y={size} fontSize={size + 1}><tspan className="blue">{count}</tspan>{limits}</text>}
      {frames.map(({ control, shape }, i) => <FrameShapes key={control.id} placed={{ control, shape, x: 2, y: top + i * line }} />)}
      {letters && <Between from={letters[0]} to={letters[1]} at={[4, height - 4]} size={size * 0.8} />}
    </svg>
  )
}
