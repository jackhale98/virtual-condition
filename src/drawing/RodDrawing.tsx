import { useId, useMemo } from 'react'
import type { DrawingProps } from './props'
import { layoutRod } from './rod-layout'
import { Arrow, DatumSymbol, FramePick, grow, Leader, line, NoteShapes, Pick, reach, SizeAcross } from './shapes'
import { RedRing } from './symbols'
import type { Box } from './layout'

/** A rod or a pin seen from the side, with every callout. One view is enough for a round part. */
export function RodDrawing(props: DrawingProps) {
  const { part, width, height, own: ownId, placing = false, selected, sizable = false, framed = true, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutRod(part, width, height), [part, width, height])
  const { own: { box, id }, view, callout, text, leads, boxes, beside, breaks: [off, on] } = at
  const title = useId()
  const yours = ownId?.includes(id)
  const target = yours && onAttach
  const foot = box.y + box.height
  const axis = box.y + box.height / 2
  const sizeText = <text x={callout.x} y={callout.y} fontSize={text + 1} className={yours && sizable ? 'blue' : undefined}>{callout.limits}</text>

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}: diameter ${callout.limits.slice(1)}, ${at.length.text} long`}</title>
      <path d={`${line(at.outline)}Z`} className="view" />
      <path d={at.across.map(line).join('')} className="view-line" />
      <path d={`M${view.x - 12},${axis}H${view.x + view.width + 12}`} className="center" />
      <SizeAcross {...at.length} top={view.y + view.height} size={text} />
      {at.note && <NoteShapes note={at.note} />}
      {at.locked.map((placed) => (
        <g key={placed.control.id}>
          {leads[placed.control.id] && <Leader points={leads[placed.control.id] ?? []} />}
          <FramePick placed={placed} to="look" onPick={onLook} selected={selected} />
        </g>
      ))}

      <g className={yours ? 'yours' : undefined}>
        {target && framed && (
          <Pick label={`Surface of the ${part.id.replaceAll('-', ' ')}`} on={() => { onAttach('surface') }}>
            <rect {...reach(box)} className="reach target" />
          </Pick>
        )}
        {yours && <path d={`M${box.x},${box.y}h${box.width}M${box.x},${foot}h${box.width}`} className="own-edge" />}
        <g className="ink">
          <path d={`${line(leads.callout ?? [])}V${foot}M${box.x - 3},${box.y}H${beside - 7}M${box.x - 3},${foot}H${beside - 14}`} className="thin" />
          <Arrow from={[beside, axis]} to={[beside, box.y]} />
          <Arrow from={[beside, axis]} to={[beside, foot]} />
          <DatumSymbol {...at.datum} size={text} />
        </g>
        {target ? (
          <Pick label={`Size dimension, ${callout.limits}`} on={() => { onAttach('size') }}>
            <rect {...reach(boxes.callout as Box)} className="reach target" />
            {selected === 'size' && <rect {...grow(boxes.callout as Box, 5)} className="chosen" />}
            <g className="ink">{sizeText}</g>
          </Pick>
        ) : <g className="ink">{sizeText}</g>}
        {leads.surface && <Leader points={leads.surface} />}
        {[at.onSize, at.onSurface].map((list) => list.map((placed) => (
          <FramePick key={placed.control.id} placed={placed} to="edit" onPick={yours ? onSelect : undefined} selected={selected} stacked={list.length > 1} />
        )))}
      </g>
      {off && on && <g pointerEvents="none"><path d={`${line(off)}L${line([...on].reverse()).slice(1)}Z`} className="gap" /><path d={line(off)} className="thin" /><path d={line(on)} className="thin" /></g>}
      {rings.flatMap((name) => { const ring = boxes[name]; return ring ? [<RedRing key={name} {...ring} />] : [] })}
    </svg>
  )
}
