import type { Part } from '../engine'

export type AttachPoint = 'size' | 'surface'

/** What every kind of drawing takes. */
export type DrawingProps = {
  part: Part
  width: number
  height: number
  /** The feature the player controls. Its callouts are blue and can be picked. */
  own?: string
  /** Set while the player is placing a control, so the places it can go stand out. */
  placing?: boolean
  /** The id of the control being edited. */
  selected?: string | undefined
  /** Whether the player sets the size limits too, which are then blue. `selected` is `size` while they are edited. */
  sizable?: boolean
  onAttach?: (to: AttachPoint) => void
  onSelect?: (control: string) => void
  /** Called when a locked frame is picked, to see on the part what it allows. */
  onLook?: (control: string) => void
  /** Names from the layout's boxes to ring in red pencil. */
  rings?: readonly string[]
}
