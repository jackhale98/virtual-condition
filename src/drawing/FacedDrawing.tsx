import { useId, useMemo } from 'react'
import type { Vec2 } from '../engine'
import { layoutFaced } from './faced-layout'
import type { Box } from './layout'
import type { DrawingProps } from './props'
import { Arrow, DatumSymbol, FramePick, grow, Leader, line, NoteShapes, Pick, reach } from './shapes'
import { RedRing } from './symbols'

const closed = (points: readonly Vec2[]) => `${line(points)}Z`
const paths = (list: readonly Vec2[][]) => list.map(line).join('')

/** A part made from pieces whose seating face is the player's: straight at that face, and with the face on edge. */
export function FacedDrawing(props: DrawingProps) {
  const { part, width, height, own: ownId, placing = false, selected, sizable = false, framed = true, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutFaced(part, width, height), [part, width, height])
  const { text, boxes, leads, callout, along: [from, to], seat } = at
  const title = useId()
  const name = part.id.replaceAll('-', ' ')
  const slab = part.features.find((f) => f.kind === 'slab')
  const letter = part.datumFeatures.find((d) => d.feature === slab?.id)?.letter ?? ''
  const yours = slab && ownId?.includes(slab.id)
  const target = yours && onAttach
  const [[ax, ay], [bx, by]] = seat
  const words = <text x={callout.x} y={callout.y} fontSize={text + 1} className={yours && sizable ? 'blue' : undefined}>{callout.words}</text>
  // On a thin part the arrows point in from outside.
  const tight = Math.hypot(to[0] - from[0], to[1] - from[1]) <= 30
  const past = (p: Vec2, q: Vec2): Vec2 => { const d = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1; return [p[0] + ((p[0] - q[0]) / d) * 20, p[1] + ((p[1] - q[1]) / d) * 20] }

  return (
    <svg width={width} height={height} viewBox={`0 0 ${at.width} ${at.height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${name}, ${callout.words} thick, seen straight at face ${letter} and from the side`}</title>
      {at.beyond.map((o, i) => <path key={i} d={closed(o)} className="view" />)}
      <path d={closed(at.outline)} className="view" />
      {at.steps.map((s, i) => <rect key={i} {...s} className="view" />)}
      <path d={paths(at.hidden)} className="hidden" />
      {at.openings.map((o, i) => <circle key={i} cx={o.at[0]} cy={o.at[1]} r={o.radius} className="hole small" />)}
      <path d={paths(at.centers)} className="center" />
      <path d={paths(at.extensions)} className="thin" />
      {at.locked.map((placed) => (
        <g key={placed.control.id}>
          {leads[placed.control.id] && <Leader points={leads[placed.control.id] ?? []} />}
          <FramePick placed={placed} to="look" onPick={onLook} selected={selected} />
        </g>
      ))}
      <NoteShapes note={at.note} onPick={onLook} selected={selected} />
      {at.datums.map((d) => <DatumSymbol key={d.letter} {...d} size={text} />)}

      <g className={yours ? 'yours' : undefined}>
        {target && framed && (
          <Pick label={`Face ${letter} of the ${name}`} on={() => { onAttach('surface') }}>
            <rect x={Math.min(ax, bx) - 11} y={Math.min(ay, by) - 11} width={Math.abs(ax - bx) + 22} height={Math.abs(ay - by) + 22} className="reach target" />
            <path d={closed(at.outline)} className="reach target" />
          </Pick>
        )}
        {yours && <path d={line(seat)} className="own-edge" />}
        <g className="ink">
          <path d={`${line(leads.callout ?? [])}${line([from, to])}`} className="thin" />
          <Arrow from={tight ? past(from, to) : to} to={from} />
          <Arrow from={tight ? past(to, from) : from} to={to} />
        </g>
        {target ? (
          <Pick label={`Size dimension, ${callout.words}`} on={() => { onAttach('size') }}>
            <rect {...reach(boxes.callout as Box)} className="reach target" />
            {selected === 'size' && <rect {...grow(boxes.callout as Box, 5)} className="chosen" />}
            <g className="ink">{words}</g>
          </Pick>
        ) : <g className="ink">{words}</g>}
        {leads.surface && <Leader points={leads.surface} />}
        {[at.onSize, at.onSurface].map((list) => list.map((placed) => (
          <FramePick key={placed.control.id} placed={placed} to="edit" onPick={yours ? onSelect : undefined} selected={selected} stacked={list.length > 1} />
        )))}
      </g>
      {rings.flatMap((ringed) => { const ring = boxes[ringed]; return ring ? [<RedRing key={ringed} {...ring} />] : [] })}
    </svg>
  )
}
