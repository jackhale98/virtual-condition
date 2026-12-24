import { useId, useMemo } from 'react'
import type { DrawingProps } from './props'
import { layoutRod } from './rod-layout'
import { Arrow, DatumSymbol, FramePick, grow, Leader, line, Pick, reach, SizeAcross } from './shapes'
import { RedRing } from './symbols'
import type { Box } from './layout'

/** A rod or a pin seen from the side, with every callout. One view is enough for a round part. */
export function RodDrawing(props: DrawingProps) {
  const { part, width, height, own: ownId, placing = false, selected, sizable = false, framed = true, onAttach, onSelect, onLook, rings = [] } = props
  const at = useMemo(() => layoutRod(part, width, height), [part, width, height])
  const { own: { box, id }, callout, text, leads, boxes, beside } = at
  const title = useId()
  const yours = ownId === id
  const target = yours && onAttach
  const foot = box.y + box.height
  const axis = box.y + box.height / 2
  const sizeText = <text x={callout.x} y={callout.y} fontSize={text + 1} className={yours && sizable ? 'blue' : undefined}>{callout.limits}</text>

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group" aria-labelledby={title} className={`drawing${placing ? ' placing' : ''}`}>
      <title id={title}>{`Drawing of the ${part.id.replaceAll('-', ' ')}: diameter ${callout.limits.slice(1)}, ${at.length.text} long`}</title>
      <rect {...box} className="view" />
      <path d={`M${box.x - 12},${axis}H${box.x + box.width + 12}`} className="center" />
      <SizeAcross {...at.length} top={foot} size={text} />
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
      {rings.flatMap((name) => { const ring = boxes[name]; return ring ? [<RedRing key={name} {...ring} />] : [] })}
    </svg>
  )
}
