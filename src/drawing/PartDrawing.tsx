import type { Part } from '../engine'
import { EdgeDrawing } from './EdgeDrawing'
import { PlateDrawing } from './PlateDrawing'
import type { DrawingProps } from './props'
import { ShaftDrawing } from './ShaftDrawing'

export type { AttachPoint } from './props'

type Shape = 'holes' | 'edge' | 'shaft'

/** Which drawing fits a part, or none if this version cannot draw it. */
export function shapeOf({ features }: Part): Shape | undefined {
  if (features.some((f) => f.kind === 'cylinders')) return 'holes'
  if (features.filter((f) => f.kind === 'turned').length === 3) return 'shaft'
  return features.some((f) => f.kind === 'edge' && f.stations.length > 4) ? 'edge' : undefined
}

/** The drawing of any part the game can draw. */
export function PartDrawing(props: DrawingProps) {
  switch (shapeOf(props.part)) {
    case 'holes': return <PlateDrawing {...props} />
    case 'edge': return <EdgeDrawing {...props} />
    case 'shaft': return <ShaftDrawing {...props} />
    case undefined: throw new Error(`There is no drawing for ${props.part.id} yet`)
  }
}
