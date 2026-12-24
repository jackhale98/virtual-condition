import type { Part } from '../engine'
import { BoreDrawing } from './BoreDrawing'
import { EdgeDrawing } from './EdgeDrawing'
import { PlateDrawing } from './PlateDrawing'
import type { DrawingProps } from './props'
import { ShaftDrawing } from './ShaftDrawing'

export type { AttachPoint } from './props'

type Shape = 'bore' | 'holes' | 'edge' | 'shaft'

/** Which drawing fits a part, or none if this version cannot draw it. */
export function shapeOf({ features }: Part): Shape | undefined {
  if (features.some((f) => f.kind === 'cylinders')) return features.some((f) => f.kind === 'cylinders' && f.material === 'internal' && f.centers.length === 1) ? 'bore' : 'holes'
  if (features.filter((f) => f.kind === 'turned').length === 3) return 'shaft'
  return features.some((f) => f.kind === 'edge' && f.stations.length > 4) ? 'edge' : undefined
}

/** The drawing of any part the game can draw. */
export function PartDrawing(props: DrawingProps) {
  switch (shapeOf(props.part)) {
    case 'bore': return <BoreDrawing {...props} />
    case 'holes': return <PlateDrawing {...props} />
    case 'edge': return <EdgeDrawing {...props} />
    case 'shaft': return <ShaftDrawing {...props} />
    case undefined: throw new Error(`There is no drawing for ${props.part.id} yet`)
  }
}
