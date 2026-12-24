import { type ReactNode, useRef } from 'react'
import type { Part } from '../engine'
import { type AttachPoint, PartDrawing } from '../drawing/PartDrawing'
import { useSize } from './hooks'

export type SheetName = 'own' | 'mate'

type Props = {
  own: Part
  /** The part it must fit. A part that only has to work by itself has none. */
  mate: Part | undefined
  feature: string
  sheet: SheetName
  onSheet: (sheet: SheetName) => void
  placing: boolean
  selected: string | undefined
  /** Whether the player sets the size limits too. */
  sizable: boolean
  /** Whether there are any controls to put on the part. */
  framed: boolean
  rings: readonly string[]
  onAttach: (to: AttachPoint) => void
  onSelect: (control: string) => void
  onLook: (control: string) => void
  /** What to do next, beside the tabs. */
  help?: ReactNode
  children?: ReactNode
}

const title = (id: string) => id.charAt(0).toUpperCase() + id.slice(1)

/** The paper with the player's drawing, and behind it the drawing of the part it must fit. */
export function Sheet({ own, mate, feature, sheet, onSheet, placing, selected, sizable, framed, rings, onAttach, onSelect, onLook, help, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(box)
  const tab = (name: SheetName, part: Part, note: string) => (
    <button type="button" role="tab" id={`tab-${name}`} aria-controls="sheet-view" aria-selected={sheet === name} onClick={() => { onSheet(name) }}>
      {title(part.id.replaceAll('-', ' '))} <small>{note}</small>
    </button>
  )
  return (
    <div className="page">
      <div className="page-top">
        <div className="tabs" role="tablist" aria-label="Drawings">
          {tab('own', own, 'yours')}
          {mate && tab('mate', mate, 'locked')}
        </div>
        {help}
      </div>
      <div className="page-view" id="sheet-view" role="tabpanel" aria-labelledby={`tab-${sheet}`} ref={box}>
        {width > 200 && height > 200 && (sheet === 'own' || !mate
          ? <PartDrawing part={own} width={width} height={height} own={feature} placing={placing} selected={selected} sizable={sizable} framed={framed} onAttach={onAttach} onSelect={onSelect} onLook={onLook} rings={rings} />
          : <PartDrawing part={mate} width={width} height={height} />)}
      </div>
      {children}
    </div>
  )
}
