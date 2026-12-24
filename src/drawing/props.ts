import type { Part } from '../engine'

export type AttachPoint = 'size' | 'surface'

/** What every kind of drawing takes. */
export type DrawingProps = {
  part: Part
  width: number
  height: number
  /** The features the player controls. Their callouts are blue and can be picked. */
  own?: readonly string[]
  /** Set while the player is placing a control, so the places it can go stand out. */
  placing?: boolean
  /** The id of the control being edited. */
  selected?: string | undefined
  /** Where the player controls several features, the one they are working on. */
  active?: string | undefined
  /** Whether the player sets the size limits too, which are then blue. `selected` is `size` while they are edited. */
  sizable?: boolean
  /** Whether the player can put frames on it. Without that, the size is all there is to change. */
  framed?: boolean
  /** `on` is the feature, where the player controls several. */
  onAttach?: ((to: AttachPoint, on?: string) => void) | undefined
  onSelect?: (control: string) => void
  /** Called when a locked frame is picked, to see on the part what it allows. */
  onLook?: (control: string) => void
  /** Names from the layout's boxes to ring in red pencil. */
  rings?: readonly string[]
}
