import { type ReactNode, useRef } from 'react'
import type { Part } from '../engine'
import { MachineDrawing } from '../drawing/MachineDrawing'
import { type AttachPoint, PartDrawing } from '../drawing/PartDrawing'
import type { Machine } from '../parts/machines'
import { Guard } from './Guard'
import { useSize } from './hooks'

/** A quote is one of several drawings of the same part. Each goes by the name of the shop that sent it. Where the player has several parts, each goes by its own name. */
export type SheetName = 'own' | 'mate' | 'machine' | `quote-${string}` | `part-${string}`

type Props = {
  /** The drawing in play, which with quotes is the one whose tab is open. */
  own: Part
  /** The names of the player's parts. With more than one, each has a tab. */
  parts?: readonly string[]
  /** The names of the shops, where there are drawings to choose from. */
  quotes?: readonly string[]
  /** The part it must fit. A part that only has to work by itself has none. */
  mate: Part | undefined
  /** What it works in, if that has a sheet of its own. */
  machine: { name: string; runs: Machine } | undefined
  /** The features that are the player's, and the one they are working on where there are several. */
  features: readonly string[]
  active?: string | undefined
  sheet: SheetName
  onSheet: (sheet: SheetName) => void
  placing: boolean
  selected: string | undefined
  /** Whether the player sets the size limits too. */
  sizable: boolean
  /** Whether there are any controls to put on the part. */
  framed: boolean
  rings: readonly string[]
  /** Left out where the player cannot put anything else on it. */
  onAttach: ((to: AttachPoint, on?: string) => void) | undefined
  /** Left out where every frame is locked. */
  onSelect?: (control: string) => void
  onLook: (control: string) => void
  /** Whether the sheet has the whole screen, or more of it than it can show at once. */
  large: false | 'fits' | 'scrolls'
  onLarge: (large: boolean) => void
  /** What to do next, beside the tabs. */
  help?: ReactNode
  children?: ReactNode
}

/** Drawn this much larger when it has the whole screen, as long as everything still fits. */
const LARGEST = 1.6
const ROOMY = { width: 700, height: 400 }
/** On a phone a large sheet is larger than the screen, and is moved with a finger. */
const LEAST = { width: 560, height: 480 }
/** Lower than this there is no room for a view and its callouts, so the whole sheet is drawn smaller instead. */
const LOW = 190

/** The size to lay a sheet out for, and how much larger or smaller to draw it to fill the space there is. */
export function sheetSize(width: number, height: number, large: false | 'fits' | 'scrolls'): { width: number; height: number; zoom: number } {
  if (!large) {
    const zoom = Math.min(1, height / LOW)
    return { width: width / zoom, height: height / zoom, zoom }
  }
  if (large === 'scrolls') return { width: Math.max(LEAST.width, width), height: Math.max(LEAST.height, height), zoom: 1 }
  const zoom = Math.min(LARGEST, Math.max(1, Math.min(width / ROOMY.width, height / ROOMY.height)))
  return { width: width / zoom, height: height / zoom, zoom }
}

const title = (id: string) => id.charAt(0).toUpperCase() + id.slice(1)

/** The paper with the player's drawing, and behind it the drawing of the part it must fit. */
export function Sheet({ own, parts = [], quotes = [], mate, machine, features, active, sheet, onSheet, placing, selected, sizable, framed, rings, onAttach, onSelect, onLook, large, onLarge, help, children }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const { width, height } = useSize(box)
  const paper = sheetSize(width, height, large)
  const shown = sheet === 'mate' && mate ? 'mate' : sheet === 'machine' && machine ? 'machine' : 'own'
  const tab = (name: SheetName, called: string, note?: string) => (
    <button key={name} type="button" role="tab" id={`tab-${name}`} aria-controls="sheet-view" aria-selected={sheet === name} className={note === 'yours' ? 'mine' : undefined} onClick={() => { onSheet(name) }}>
      {title(called.replaceAll('-', ' '))}{note && <> <small>{note}</small></>}
    </button>
  )
  const names = (quotes.length || Math.max(1, parts.length)) + (mate ? 1 : 0) + (machine ? 1 : 0)
  return (
    <div className="page">
      <div className={`page-top${(mate && machine) || quotes.length || parts.length > 1 ? ' three' : ''}${names > 3 ? ' four' : ''}`}>
        <div className="tabs" role="tablist" aria-label="Drawings">
          {quotes.length ? quotes.map((shop) => tab(`quote-${shop}`, shop)) : parts.length > 1 ? parts.map((id) => tab(`part-${id}`, id, 'yours')) : tab('own', own.id, 'yours')}
          {mate && tab('mate', mate.id, 'locked')}
          {machine && tab('machine', machine.name, 'locked')}
        </div>
        {help}
        <button type="button" className="enlarge" aria-pressed={large !== false} aria-label={large ? 'Make the drawing smaller' : 'Make the drawing larger'} title={large ? 'Make the drawing smaller' : 'Make the drawing larger'} onClick={() => { onLarge(!large) }}>
          <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true"><path d={large ? 'M10.5 4v6.5H4M3.5 3.5l7 7M15.5 22v-6.5H22M22.5 22.5l-7-7' : 'M4 10V4h6M4.5 4.5l7 7M22 16v6h-6M21.5 21.5l-7-7'} /></svg>
          {large && <span>Back to the bench</span>}
        </button>
      </div>
      <div className="page-view" id="sheet-view" role="tabpanel" aria-labelledby={`tab-${sheet}`} ref={box}>
        {width > 200 && height > 0 && height <= 60 && <p className="undrawn low">No room for the drawing. Make it larger, with the button above.</p>}
        {width > 200 && height > 60 && <Guard watch={`${sheet} ${width} ${height}`} instead={() => <p className="undrawn">This drawing did not fit here. Try it larger, with the button above.</p>}><div className="page-zoom" style={paper.zoom !== 1 ? { transform: `scale(${paper.zoom})`, width: paper.width } : undefined}>{shown === 'own'
          ? <PartDrawing part={own} width={paper.width} height={paper.height} own={features} active={active} placing={placing} selected={selected} sizable={sizable} framed={framed} onAttach={onAttach} {...(onSelect && { onSelect })} onLook={onLook} rings={rings} />
          : shown === 'mate' && mate ? <PartDrawing part={mate} width={paper.width} height={paper.height} />
          : machine && <MachineDrawing machine={machine.runs} width={paper.width} height={paper.height} />}</div></Guard>}
      </div>
      {children}
    </div>
  )
}
