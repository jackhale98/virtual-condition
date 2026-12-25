import type { Part } from '../engine'
import { isBuilt } from '../parts/built'
import { flangeOf } from '../parts/flanges'
import { halfOf } from '../parts/halves'
import { housingOf } from '../parts/housings'
import { railOf } from '../parts/rails'
import { steppedOf } from '../parts/shafts'
import { skinOf } from '../parts/skins'
import { BoreDrawing } from './BoreDrawing'
import { BuiltDrawing } from './BuiltDrawing'
import { EdgeDrawing } from './EdgeDrawing'
import { facedOf } from './faced-layout'
import { FacedDrawing } from './FacedDrawing'
import { FlangeDrawing } from './FlangeDrawing'
import { HalfDrawing } from './HalfDrawing'
import { HousingDrawing } from './HousingDrawing'
import { PlateDrawing } from './PlateDrawing'
import type { DrawingProps } from './props'
import { RailDrawing } from './RailDrawing'
import { loneRod } from './rod-layout'
import { RodDrawing } from './RodDrawing'
import { ShaftDrawing } from './ShaftDrawing'
import { SkinDrawing } from './SkinDrawing'
import { SteppedDrawing } from './SteppedDrawing'
import { slabOf } from './slab-layout'
import { SlabDrawing } from './SlabDrawing'

export type { AttachPoint } from './props'

type Shape = 'built' | 'half' | 'housing' | 'flange' | 'rail' | 'faced' | 'bore' | 'boss' | 'rod' | 'holes' | 'edge' | 'shaft' | 'stepped' | 'skin' | 'slab'

/** Which drawing fits a part, or none if this version cannot draw it. */
export function shapeOf(part: Part): Shape | undefined {
  const { features } = part
  const round = features.filter((f) => f.kind === 'cylinders')
  // Where the seating face is the player's, that is what the first view looks at.
  if (facedOf(part)) return 'faced'
  if (isBuilt(part)) return 'built'
  if (halfOf(part)) return 'half'
  if (railOf(part)) return 'rail'
  if (housingOf(part)) return 'housing'
  if (flangeOf(part)) return 'flange'
  if (steppedOf(part)) return 'stepped'
  if (skinOf(part)) return 'skin'
  if (slabOf(part)) return 'slab'
  if (loneRod(part)) return 'rod'
  if (round.some((f) => f.material === 'internal' && f.centers.length === 1)) return 'bore'
  // Holes that are measured from two sides are on the same kind of sheet. Others are datum B themselves.
  if (round.some((f) => f.material === 'internal') && features.some((f) => f.kind === 'plane' && f.normal === 'x')) return 'bore'
  if (round.some((f) => f.id === 'boss')) return 'boss'
  if (round.length) return 'holes'
  if (features.filter((f) => f.kind === 'turned').length === 3) return 'shaft'
  return features.some((f) => f.kind === 'edge' && f.stations.length > 4) ? 'edge' : undefined
}

/** The drawing of any part the game can draw. */
export function PartDrawing(props: DrawingProps) {
  switch (shapeOf(props.part)) {
    case 'built': return <BuiltDrawing {...props} />
    case 'half': return <HalfDrawing {...props} />
    case 'housing': return <HousingDrawing {...props} />
    case 'rail': return <RailDrawing {...props} />
    case 'flange': return <FlangeDrawing {...props} />
    case 'faced': return <FacedDrawing {...props} />
    case 'bore':
    case 'boss': return <BoreDrawing {...props} />
    case 'rod': return <RodDrawing {...props} />
    case 'holes': return <PlateDrawing {...props} />
    case 'edge': return <EdgeDrawing {...props} />
    case 'skin': return <SkinDrawing {...props} />
    case 'slab': return <SlabDrawing {...props} />
    case 'shaft': return <ShaftDrawing {...props} />
    case 'stepped': return <SteppedDrawing {...props} />
    case undefined: throw new Error(`There is no drawing for ${props.part.id} yet`)
  }
}
